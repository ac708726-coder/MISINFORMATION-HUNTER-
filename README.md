# Misinformation Hunter

Paste a message you're not sure about. A group of AI agents looks for evidence, argues both sides and gives a verdict, with links to every source it used.

![A sample check: the claim is struck out and marked False](docs/images/verdict.png)

I built this because everyone gets forwards like "Earth will have 3 days of total darkness next month", and checking them properly takes longer than most people will spend.

## What it does

You paste a claim on the home page.

![The home page with a box for the claim](docs/images/home.png)

You get one of four answers: true, false, misleading or not enough evidence. The last one matters. If the sources are weak, it says so instead of guessing.

Under the verdict you can read each quote, open the page it came from and see how reliable that site was rated.

![Numbered quotes with their sources and ratings](docs/images/evidence.png)

The home page also has a lens you can drag over a claim to see what's underneath.

![A round lens showing the evidence under a claim](docs/images/lens.png)

The screenshots show sample checks that come with the project.

## How it works

There are five agents, each in its own file in `hunter/`:

1. **Claim splitter** separates what can be checked from opinion.
2. **Evidence hunter** searches the web and picks useful passages.
3. **Source judge** rates each site as strong, medium or weak.
4. **Debate** has one side argue the claim is true and the other that it's false or misleading.
5. **Judge** reads the evidence and decides, or asks for another search.

LangGraph connects them:

```mermaid
flowchart TD
    start([Pasted text]) --> split[Split into claims]
    split --> next{Any claim left?}
    next -- no --> done([Finished])
    next -- yes --> search[Search for evidence]
    search --> rate[Rate the sources]
    rate -- only weak sources --> recognised[Search recognised sites]
    recognised --> rate
    rate --> argue[Argue both sides]
    argue --> rule[Judge]
    rule -- not enough evidence --> again[Search for what is missing]
    again -- found something --> rate
    again -- found nothing --> record[Record the verdict]
    rule -- decided, or 3 searches used --> record
    record --> next
```

Some decisions I didn't want to leave to the AI:

- It picks passages by number and the code copies the words, so it can't make up a quote.
- A verdict that cites evidence that doesn't exist is rejected.
- A true, false or misleading verdict needs one strong source or two separate medium ones.
- Progress is saved at every step. If the free AI limit runs out halfway, the check can carry on later.

## Built with

Python, LangGraph, FastAPI and PostgreSQL for the checking service. Next.js, TypeScript and Tailwind CSS for the website. The models run on Groq's free plan and search uses Tavily.

## Run it yourself

You need Python 3.12, Node.js, and free keys from [Groq](https://console.groq.com/keys) and [Tavily](https://app.tavily.com).

```
git clone https://github.com/ac708726-coder/MISINFORMATION-HUNTER-.git
cd MISINFORMATION-HUNTER-
pip install -r requirements.txt
copy .env.example .env
```

Put your two keys in `.env`. To use Groq for everything, also set:

```
READER_PROVIDER=groq
READER_MODEL=openai/gpt-oss-20b
```

Start the checking service:

```
python -m uvicorn api.main:app --port 8000
```

In a second terminal, start the website, then open http://localhost:3000:

```
cd web
npm install
npm run dev
```

Checks are saved as files in `data/cases`. To use PostgreSQL instead, set `DATABASE_URL` in `.env`. The tables are created for you.

Run the tests with `python -m pytest`.

## Folders

| Folder | What's inside |
|---|---|
| `hunter/` | The agents and the workflow |
| `api/` | The checking service |
| `web/` | The website |
| `notebooks/` | Where I tried out each agent |
| `tests/` | Tests |
| `docs/` | Hosting and security notes |

## Where it stands

The website, the workflow and the database pass their tests, which use stand-in AI answers. I'm still testing full checks with the real models, and the site isn't online yet.

Known limits: it only reads public web pages, not photos or videos. The AI can misread a source, which is why every quote links back to the original. Smaller fact-checking sites are sometimes rated too low.

Next, I want to finish the live tests and put it online. The steps are in [docs/hosting.md](docs/hosting.md).
