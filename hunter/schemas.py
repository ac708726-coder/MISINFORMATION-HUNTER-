"""The case file: the shared record every agent reads from and adds to."""

from datetime import date
from enum import Enum

from pydantic import BaseModel, Field


class Verdict(str, Enum):
    TRUE = "true"
    FALSE = "false"
    MISLEADING = "misleading"
    NOT_ENOUGH_EVIDENCE = "not enough evidence"


class Claim(BaseModel):
    id: str  # C1, C2, ...
    text: str


class Evidence(BaseModel):
    id: str  # E1, E2, ...
    claim_id: str
    url: str
    title: str
    quote: str  # exact words copied from the page
    context: str = ""  # the page text around the quote; a quoted myth may be corrected here
    published: str | None = None
    strength: str | None = None  # strong, medium or weak; set by the source judge
    strength_reason: str = ""
    copy_of: str | None = None  # the id of evidence with the same text on another site


class Argument(BaseModel):
    side: str  # prosecutor or defender
    claim_id: str
    text: str
    quoted: str = ""  # the exact words from the evidence that back this point
    cites: list[str] = Field(default_factory=list)


class Ruling(BaseModel):
    claim_id: str
    verdict: Verdict
    reason: str
    cites: list[str] = Field(default_factory=list)
    missing: str | None = None  # what to search for next, if evidence is weak


class CaseFile(BaseModel):
    submitted_text: str
    claims: list[Claim] = Field(default_factory=list)
    evidence: list[Evidence] = Field(default_factory=list)
    arguments: list[Argument] = Field(default_factory=list)
    rulings: list[Ruling] = Field(default_factory=list)
    rounds: dict[str, int] = Field(default_factory=dict)  # searches made for each claim
    left_out: list[str] = Field(default_factory=list)  # opinions and other parts that can't be checked
    not_checked: list[str] = Field(default_factory=list)  # claims over the limit for one post
    notes: list[str] = Field(default_factory=list)  # rejected or overstated debate points
    stopped: str | None = None  # why the check paused, if it did
    checked_on: date | None = None  # set when every claim has a ruling

    def check_citations(self, item: Argument | Ruling) -> None:
        """Reject citations to evidence that doesn't exist for this claim."""
        known = {e.id for e in self.evidence if e.claim_id == item.claim_id}
        invented = [c for c in item.cites if c not in known]
        if invented:
            raise ValueError(f"Cites evidence that does not exist for {item.claim_id}: {invented}")
        if (
            isinstance(item, Ruling)
            and item.verdict is not Verdict.NOT_ENOUGH_EVIDENCE
            and not item.cites
        ):
            raise ValueError(f"The verdict on {item.claim_id} cites no evidence")
