import pytest

from hunter.schemas import Argument, CaseFile, Claim, Evidence, Ruling, Verdict


@pytest.fixture
def case():
    return CaseFile(
        submitted_text="sample",
        claims=[Claim(id="C1", text="one"), Claim(id="C2", text="two")],
        evidence=[Evidence(id="E1", claim_id="C1", url="https://example.com", title="t", quote="q")],
    )


def test_real_citation_is_accepted(case):
    case.check_citations(Argument(side="defender", claim_id="C1", text="x", cites=["E1"]))


def test_invented_citation_is_rejected(case):
    with pytest.raises(ValueError, match="does not exist"):
        case.check_citations(Argument(side="defender", claim_id="C1", text="x", cites=["E9"]))


def test_evidence_from_another_claim_is_rejected(case):
    with pytest.raises(ValueError, match="does not exist"):
        case.check_citations(Argument(side="defender", claim_id="C2", text="x", cites=["E1"]))


def test_verdict_needs_a_citation(case):
    with pytest.raises(ValueError, match="cites no evidence"):
        case.check_citations(Ruling(claim_id="C1", verdict=Verdict.FALSE, reason="x"))


def test_not_enough_evidence_needs_no_citation(case):
    case.check_citations(Ruling(claim_id="C1", verdict=Verdict.NOT_ENOUGH_EVIDENCE, reason="x"))
