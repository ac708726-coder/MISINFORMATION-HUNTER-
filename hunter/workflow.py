"""Connect the five agents with LangGraph: a post goes in, and a case file with verdicts comes out.

Each box in the graph is one step, and the `after_...` functions choose the next one.
Every step saves the case, so a check that stops at a daily limit can carry on later.
"""

import hashlib
from collections.abc import Callable
from datetime import date
from typing import Literal, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from . import config, llm
from .claim_splitter import split_claims
from .debate import debate
from .evidence_hunter import hunt
from .judge import judge, well_supported
from .schemas import CaseFile, Claim, Evidence, Ruling, Verdict
from .source_judge import mark_copies, rate_sources
from .store import store

KEEP_DAYS = 7  # reuse a finished check for this long
MAX_STEPS = 100  # a safety stop, well above what 3 claims with 3 rounds each can need

# Searched directly when the open web gives only weak sources.
RECOGNISED_SITES = [
    "snopes.com", "politifact.com", "factcheck.org", "fullfact.org", "reuters.com", "apnews.com",
    "boomlive.in", "altnews.in", "factly.in", "vishvasnews.com", "britannica.com", "who.int", "nasa.gov",
]


def check_id(post: str) -> str:
    """The same post always gets the same id, ignoring capitals and spacing."""
    key = " ".join(post.split()).casefold()
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def save(case: CaseFile) -> None:
    store().write(check_id(case.submitted_text), case)


def load(post: str) -> CaseFile | None:
    """Return a saved check that is unfinished or still recent."""
    case = store().read(check_id(post))
    if case and case.checked_on and (date.today() - case.checked_on).days > KEEP_DAYS:
        return None
    return case


def investigate(post: str, report: Callable[[str], None] = print, fresh: bool = False) -> CaseFile:
    """Check a post. `report` receives a line of progress at each step."""
    if not post.strip():
        raise ValueError("Enter some text to check.")
    case = None if fresh else load(post)
    if case and case.checked_on:
        report(f"Already checked on {case.checked_on:%d %B %Y}. Showing the saved result.")
        return case
    if case:
        report("Carrying on with a check that stopped earlier.")
    case = case or CaseFile(submitted_text=post)
    case.stopped = None

    try:
        for line in GRAPH.stream({"case": case}, {"recursion_limit": MAX_STEPS}, stream_mode="custom"):
            report(line)
        case.checked_on = date.today()
    except llm.UsageLimitReached as limit:
        case.stopped = str(limit)
        report(f"Paused: {limit}")
    save(case)
    return case


class State(TypedDict, total=False):
    """What the steps pass along. The case file holds everything worth keeping."""

    case: CaseFile
    claim: Claim | None  # the claim being checked now
    found: int  # quotes added by the latest search
    ruling: Ruling  # the judge's latest answer, not final yet
    notes: list[str]


# Steps


def split(state: State) -> State:
    case = state["case"]
    _say("Splitting the post into claims")
    claims, case.left_out = split_claims(case.submitted_text)
    case.claims = claims[: config.MAX_CLAIMS]
    case.not_checked = [c.text for c in claims[config.MAX_CLAIMS :]]
    save(case)
    return {"case": case}


def next_claim(state: State) -> State:
    case = state["case"]
    ruled = {r.claim_id for r in case.rulings}
    claim = next((c for c in case.claims if c.id not in ruled), None)
    if claim:
        _say(f"{claim.id}: {claim.text}")
    return {"claim": claim}


def search(state: State) -> State:
    _say("  Searching for evidence")
    return _gather(state)


def rate(state: State) -> State:
    case, claim = state["case"], state["claim"]
    unrated = [e for e in _evidence(case, claim) if e.strength is None]
    if unrated:
        rate_sources(claim, unrated)
        mark_copies(_evidence(case, claim))
        save(case)
    return {"case": case}


def search_recognised(state: State) -> State:
    _say("  Only weak sources so far. Searching recognised sites")
    return _gather(state, query=state["claim"].text, sites=RECOGNISED_SITES)


def argue(state: State) -> State:
    case, claim = state["case"], state["claim"]
    quotes = len(_evidence(case, claim))
    _say(f"  Debating {quotes} {'quote' if quotes == 1 else 'quotes'}")
    case.arguments = [a for a in case.arguments if a.claim_id != claim.id]
    arguments, rejected = debate(case, claim)
    case.arguments += arguments
    return {"case": case, "notes": [f"{claim.id} rejected, {r}" for r in rejected]}


def rule(state: State) -> State:
    claim = state["claim"]
    _say("  Judging")
    ruling, overstated = judge(state["case"], claim)
    return {"ruling": ruling, "notes": state["notes"] + [f"{claim.id} went too far, {n}" for n in overstated]}


def search_again(state: State) -> State:
    missing = state["ruling"].missing
    _say(f"  Not enough evidence. Searching again: {missing}")
    result = _gather(state, query=missing)
    if not result["found"]:
        _say("  Nothing new was found")
    return result


def record(state: State) -> State:
    case, ruling = state["case"], state["ruling"]
    case.notes += state["notes"]
    case.rulings.append(ruling)
    save(case)
    _say(f"  Verdict: {ruling.verdict.value}")
    return {"case": case}


# Choices between steps


def at_start(state: State) -> Literal["split", "next_claim"]:
    """A check that stopped earlier already has its claims."""
    case = state["case"]
    return "next_claim" if case.claims or case.left_out else "split"


def after_next_claim(state: State) -> Literal["search", "rate", "__end__"]:
    claim = state["claim"]
    if claim is None:
        return END
    return "rate" if claim.id in state["case"].rounds else "search"  # a stopped check may only need rating


def after_rate(state: State) -> Literal["search_recognised", "argue"]:
    """A debate over weak sources can't lead to a verdict, so look for better ones first."""
    first_round = state["case"].rounds[state["claim"].id] == 1
    if first_round and _rounds_left(state) and not well_supported(_evidence(state["case"], state["claim"])):
        return "search_recognised"
    return "argue"


def after_rule(state: State) -> Literal["search_again", "record"]:
    ruling = state["ruling"]
    unsure = ruling.verdict is Verdict.NOT_ENOUGH_EVIDENCE
    return "search_again" if unsure and ruling.missing and _rounds_left(state) else "record"


def after_search_again(state: State) -> Literal["rate", "record"]:
    return "rate" if state["found"] else "record"


# Helpers


def _say(line: str) -> None:
    """Send a line of progress to whoever is watching."""
    get_stream_writer()(line)


def _evidence(case: CaseFile, claim: Claim) -> list[Evidence]:
    return [e for e in case.evidence if e.claim_id == claim.id]


def _rounds_left(state: State) -> bool:
    return state["case"].rounds.get(state["claim"].id, 0) < config.MAX_ROUNDS


def _gather(state: State, query: str | None = None, sites: list[str] | None = None) -> State:
    """Search once and save what was found."""
    case, claim = state["case"], state["claim"]
    used = frozenset(e.url for e in _evidence(case, claim))
    found, _ = hunt(claim, first_id=len(case.evidence) + 1, query=query, sites=sites, skip=used)
    case.evidence += found
    case.rounds[claim.id] = case.rounds.get(claim.id, 0) + 1
    save(case)
    return {"case": case, "found": len(found)}


def build_graph():
    graph = StateGraph(State)
    for step in (split, next_claim, search, rate, search_recognised, argue, rule, search_again, record):
        graph.add_node(step.__name__, step)
    graph.add_conditional_edges(START, at_start)
    graph.add_edge("split", "next_claim")
    graph.add_conditional_edges("next_claim", after_next_claim)
    graph.add_edge("search", "rate")
    graph.add_conditional_edges("rate", after_rate)
    graph.add_edge("search_recognised", "rate")
    graph.add_edge("argue", "rule")
    graph.add_conditional_edges("rule", after_rule)
    graph.add_conditional_edges("search_again", after_search_again)
    graph.add_edge("record", "next_claim")
    return graph.compile()


GRAPH = build_graph()
