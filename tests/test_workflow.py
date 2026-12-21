"""Check every path through the workflow with stand-in answers: no AI or web requests."""

from datetime import date, timedelta

import pytest

from hunter import llm, search, store, workflow
from hunter.claim_splitter import SplitResult
from hunter.debate import Points
from hunter.evidence_hunter import Choice, SearchPlan
from hunter.judge import Decision
from hunter.schemas import Verdict
from hunter.source_judge import Ratings

QUOTE = "The old bridge in the town was closed to all traffic for repairs during the whole of last year."


class World:
    """Stands in for the AI and the web, and counts what was asked."""

    def __init__(self):
        self.claims = ["The old bridge was closed."]
        self.strengths = ["strong"]  # one per rating call; the last one repeats
        self.verdicts = ["true"]  # one per ruling; the last one repeats
        self.search_next = ""
        self.finds_pages = True
        self.fail_on = None  # an answer type that hits the daily limit
        self.asked = []
        self.searches = []

    def next(self, values):
        return values.pop(0) if len(values) > 1 else values[0]

    def ask(self, model, system, user, answer):
        if answer is self.fail_on:
            raise llm.UsageLimitReached("Daily limit reached.")
        self.asked.append(answer.__name__)
        if answer is SplitResult:
            return SplitResult(claims=self.claims, left_out=["Share now!"])
        if answer is SearchPlan:
            return SearchPlan(supporting="bridge closed", opposing="bridge open", official="bridge", official_sites=[])
        if answer is Choice:
            return Choice(passages=[1])
        if answer is Ratings:
            return Ratings(ratings=[{"number": 1, "strength": self.next(self.strengths), "reason": "r"}])
        if answer is Points:
            return Points(language="English", review=[], points=[])
        if answer is Decision:
            ids = [w[1:-1] for w in user.split() if w.startswith("[E")]
            return Decision(
                language="English", point_checks=[], verdict=self.next(self.verdicts), reason="r", cites=ids, search_next=self.search_next
            )
        raise AssertionError(answer)

    def search(self, query, max_results=5, sites=None):
        self.searches.append((query, sites))
        if not self.finds_pages:
            return []
        n = len(self.searches)
        return [{"url": f"https://site{n}.example/a", "title": f"Page {n}", "raw_content": f"{QUOTE} Page {n}."}]


@pytest.fixture
def world(monkeypatch, tmp_path):
    w = World()
    monkeypatch.setattr(llm, "ask", w.ask)
    monkeypatch.setattr(search, "search", w.search)
    monkeypatch.setattr(store, "_store", store.Files(tmp_path))
    return w


def run(post="The old bridge was closed. Share now!", **options):
    return workflow.investigate(post, report=lambda line: None, **options)


def test_a_clear_claim_gets_a_verdict(world):
    case = run()
    assert case.rulings[0].verdict is Verdict.TRUE
    assert case.rulings[0].cites and case.checked_on == date.today()
    assert len(world.searches) == 3


def test_weak_sources_lead_to_recognised_sites_before_the_debate(world):
    world.strengths = ["weak", "strong"]
    case = run()
    assert world.searches[3][1] == workflow.RECOGNISED_SITES
    assert world.asked.index("Points") > max(i for i, a in enumerate(world.asked) if a == "Ratings")
    assert case.rulings[0].verdict is Verdict.TRUE


def test_the_judge_can_ask_for_another_search(world):
    world.verdicts, world.search_next = ["not enough evidence", "false"], "bridge council record"
    case = run()
    assert world.searches[3] == ("bridge council record", None)
    assert case.rulings[0].verdict is Verdict.FALSE
    assert len(case.rulings) == 1
    assert len({e.id for e in case.evidence}) == len(case.evidence)


def test_searching_stops_at_the_limit(world):
    world.verdicts, world.search_next = ["not enough evidence"], "more"
    case = run()
    assert case.rounds == {"C1": workflow.config.MAX_ROUNDS}
    assert case.rulings[0].verdict is Verdict.NOT_ENOUGH_EVIDENCE


def test_nothing_found_ends_without_a_debate(world):
    world.finds_pages = False
    case = run()
    assert case.rulings[0].verdict is Verdict.NOT_ENOUGH_EVIDENCE
    assert "Points" not in world.asked and "Decision" not in world.asked


def test_only_opinion_gives_no_rulings(world):
    world.claims = []
    case = run()
    assert case.rulings == [] and case.left_out and not world.searches


def test_extra_claims_are_listed_not_dropped_silently(world):
    world.claims = [f"Claim {n}." for n in range(5)]
    case = run()
    assert len(case.rulings) == 3 and case.not_checked == ["Claim 3.", "Claim 4."]


@pytest.mark.parametrize("step", [SplitResult, SearchPlan, Ratings, Points, Decision])
def test_a_check_stopped_at_any_step_can_carry_on(world, step):
    world.fail_on = step
    stopped = run()
    assert stopped.stopped and stopped.checked_on is None and not stopped.rulings

    searches = len(world.searches)
    world.fail_on = None
    case = run()
    assert case.rulings[0].verdict is Verdict.TRUE and case.stopped is None
    if searches:
        assert len(world.searches) == searches, "it should not pay for the same searches twice"


def test_a_recent_check_is_reused(world):
    run()
    asked = len(world.asked)
    assert run("  the OLD bridge was closed.   Share now! ").rulings
    assert len(world.asked) == asked


def test_an_old_check_is_done_again(world):
    case = run()
    case.checked_on = date.today() - timedelta(days=workflow.KEEP_DAYS + 1)
    workflow.save(case)
    asked = len(world.asked)
    run()
    assert len(world.asked) > asked


def test_empty_text_is_refused(world):
    with pytest.raises(ValueError, match="Enter some text"):
        run("   ")


def test_progress_arrives_while_the_check_is_running(world):
    """The website shows each step live, so lines must not wait for the end."""
    seen = []
    workflow.investigate("The old bridge was closed.", report=lambda line: seen.append((line, len(world.asked))))
    lines = [line for line, _ in seen]
    assert lines[0] == "Splitting the post into claims" and lines[-1] == "  Verdict: true"
    first_search = next(asked for line, asked in seen if line == "  Searching for evidence")
    assert first_search < len(world.asked)


def test_the_longest_check_fits_the_step_limit(world):
    world.claims = [f"Claim {n}." for n in range(5)]
    world.strengths, world.verdicts, world.search_next = ["weak"], ["not enough evidence"], "more"
    case = run()
    assert len(case.rulings) == 3 and case.checked_on
