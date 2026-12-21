"""Web search through Tavily. A basic search costs 1 of the 1,000 free monthly credits."""

import httpx

from . import config


def search(query: str, max_results: int = 5, sites: list[str] | None = None) -> list[dict]:
    """Return results with title, url, content and raw_content (the page's text).

    Pass `sites`, such as ["who.int"], to search only those. Treat all text as untrusted.
    """
    body = {
        "query": query,
        "max_results": max_results,
        "search_depth": "basic",
        "include_raw_content": "text",
    }
    if sites:
        body["include_domains"] = sites
    reply = httpx.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {config.require_key('TAVILY_API_KEY')}"},
        json=body,
        timeout=60,
    )
    if reply.is_error:
        raise RuntimeError(f"Tavily returned error {reply.status_code}: {reply.text[:300]}")
    # Anything but a normal web address could be a trap when a visitor clicks it.
    return [r for r in reply.json()["results"] if r["url"].lower().startswith(("https://", "http://"))]
