# Telugu Dubs — Latest OTT

A free catalog-only Stremio add-on for Indian films reported as available with Telugu audio, excluding Telugu originals. It combines release listings from **OTTReleaseMovies, Trendraja, Sacnilk and 123telugu** and refreshes automatically every six hours. A second, separate catalog now covers Indian series and TV shows listed with Telugu audio, with the same exclusion of Telugu originals.

## Conflicting movie languages

Both catalogs compare 123telugu's direct Telugu label with a 91mobiles Telugu movie card for the same title, date and platform. An override of a conflicting TMDB field requires a matching IMDb movie, year and two cast members. General Telugu audio listings do not count. An unresolved conflict with a matching direct-language listing is held out of both catalogs. The reviewed Fight Maha entry uses its certification record and Times of India listing with the exact ETV Win cast because Cinemeta lacks cast data. The original TMDB facts remain in the cache and resolved conflicts appear in Originals coverage. Existing release, identity, provider and Wikidata checks still apply.

## Install

Open https://josemsd7.github.io/telugu-dub-catalog/ and click **Install in Stremio**. Existing installations keep the same catalog ID and manifest URL:

```text
https://josemsd7.github.io/telugu-dub-catalog/manifest.json
```

No playback, provider login, debrid service, paid API, API key or additional account is required. Title details are supplied by this add-on through standard `meta` endpoints, including series episode IDs, so clients such as Nuvio can open catalog entries without relying on a separate metadata add-on. Cinemeta details are cached during automatic updates; this does not add streaming links or playback. GitHub Actions runs the updates independently of ChatGPT or any OpenAI API.

When a publisher's exact Netflix title link uses an extended name, such as **Akka: The Protectors** for **Akka**, its matching main title can supply cast evidence to distinguish older namesakes. This applies only to the linked, ID-verified provider page; general title searches still require an unambiguous series identity.

For series, the exact linked Netflix page's explicit original-audio label can supersede a conflicting non-Telugu TMDB field when at least two cast members match, Telugu audio is listed, and Wikidata has no original-language facts. The conflicting field remains in coverage data. This resolves Akka's Hindi-original Netflix label versus TMDB's Tamil field. Any Telugu-original evidence or independent Wikidata conflict still excludes the title.

## Two separate catalogs

The same manifest exposes **Available in Telugu** (`movie/telugu-dubbed`) and **Available in Telugu — Series & TV** (`series/telugu-dubbed-series`). Reinstall the add-on from the existing install page if Stremio has cached the old one-catalog manifest. Movies never enter the series response, and series never enter the movie response.

The series catalog combines OTTReleaseMovies, Trendraja and 123telugu series rows, [Sacnilk’s public series/season cards](https://www.sacnilk.com/entertainmenttopbar/Recent_WebSeries), and [91mobiles’ Telugu show list](https://www.91mobiles.com/entertainment/new-telugu-web-series). It uses Cinemeta series identities, Wikidata TV IDs and public TMDB **TV** pages; films with matching names or numeric TMDB movie IDs are not used as shows. Source-listed season numbers must exist in released Cinemeta episodes. Telugu originals and non-Indian series are excluded, matching the existing film scope. Unknown or conflicting matches stay excluded. Available cast/host facts are shared across matching publisher rows to distinguish regional adaptations. For Indian series, an English-original field from TMDB alone needs publisher or Wikidata corroboration; validation found English defaults on Telugu originals.

There is one entry per IMDb series ID. Ordering uses the **original first-season premiere date, newest first**. Later seasons, Telugu dubbing releases and individual episode updates never move an older series up. Premiere dates come from season 1 episode 1 in Cinemeta, falling back to its series premiere metadata. If only the original premiere year is known, that year is used for approximate placement and the exact date is marked unavailable; completely unknown premieres sort last. The latest listed Telugu season-release date and episode-airing facts remain separate in coverage data. Source evidence is season-specific: a listed Telugu season does not confirm all seasons or all episodes. Live channels are outside this catalog. Static hosting supports browsing and pagination, not dynamic search.

91mobiles is paginated through the same public endpoint used by its Sort and Load more controls (bounded at 20 pages). Its category membership alone is not audio evidence: the matching series detail page must have an explicit `[Telugu]` label on a streaming offer. Subtitle-only labels are rejected. Native-language, cast, series/season identity and India-origin checks still apply. Detail facts are cached for six hours. Individual errors preserve the previous factual rows and appear in series status. If the pagination endpoint is unavailable but the canonical public list page still loads, the latest visible page is refreshed while prior rows are retained; this is explicitly reported as partial coverage. If both requests fail, the last successful source snapshot is used. The hosting check on October 27, 2026 returned HTTP 403 for pagination, so a local successful fetch is not presented as proof that the hosted source is live.

The exact SV Telugu OTT URL was rechecked in the browser on October 27, 2026 and returned “This request was blocked — 403 Forbidden” before the Series tab could load. There is no verified adapter for that tab, and it contributes no titles. This is an access limitation in this environment, not a claim that the site is unavailable to other visitors.

Series sources and identity caches are stored separately in `data/series.json`. Series refresh failure preserves the previous series snapshot. Both catalogs refresh on the existing six-hour workflow and use hosted poster images.

Static pagination also exports an empty response at the exact item count, such as `skip=27.json` after 27 series. Nuvio Desktop's Home preview follows that offset even after a short first page; returning JSON instead of a 404 lets it retain the completed series row. The same end-of-catalog response is included for movies.

- [Series source status and freshness](https://josemsd7.github.io/telugu-dub-catalog/series/status.json)
- [Series coverage and exclusions](https://josemsd7.github.io/telugu-dub-catalog/series/coverage.json)

## Movie discovery and coverage

The latest-releases catalog covers a **rolling 365 days of source-listed OTT dates**. The publisher pages can contain older archives; those older rows are outside this catalog's scope.

- **OTTReleaseMovies:** its factual release table, including dubbing direction, dates, platforms and cast.
- **Trendraja:** its Telugu OTT release table, including dates, platforms and Film/Series categories. The table's Telugu context is an audio-availability report, not evidence that a film was originally Telugu.
- **Sacnilk:** public OTT movie cards, their platform and availability-language fields, and public pagination. Pages run at concurrency two and stop after the recent window. Movie-page year hints help avoid matching a different-year remake. A safety limit of 50 pages prevents runaway pagination.
- **123telugu:** only the **OTT Releases** tab of its theatrical/OTT page. Explicit labels such as `Tamil Film - Telugu Dub` establish dubbing direction; Telugu originals and entries without a Telugu audio label are excluded. Linked Netflix pages supply title-bound Movie/TVSeries cast facts to disambiguate namesakes. Month/day dates infer the nearest year within 183 days of fetching, including December/January rollover; that inference is retained in coverage data. The page has a short rotating release window, so previously observed rows are retained within the 365-day window and refreshed schedules replace matching title/platform rows. This does not backfill releases absent from the page.
- **SV Telugu OTT:** the supplied URL returned HTTP 403 to automated requests during validation on October 23, 2026. No unverified live adapter or cached search-engine results are used for it.

Only factual metadata is extracted. Article prose and publisher platform artwork are not republished. The catalog preview and detail page use the existing exact-IMDb-ID Cinemeta title synopsis, when present, rather than source verification prose. If Cinemeta has no plot, the preview and detail page use an original, manually reviewed factual synopsis from an identity-matched provider or classification record when available (see [`src/reviewed-plots.mjs`](src/reviewed-plots.mjs) for exact IMDb IDs, title, year, cast and provenance). The fallback is presentation-only and never affects title selection, ordering, dates or audio evidence. A title with no independently reviewed synopsis retains the short reported Telugu OTT date/platform note; no unknown plot is guessed. A valid exact-ID cached plot survives a subsequent blank metadata response. New verified fallback records can be added to this registry without changing the source snapshots. Release and language verification evidence stays in the source snapshots and coverage reports; no new API or installation is needed.

Coverage is not exhaustive. These websites can omit films, report wrong dates or audio languages, or disagree. The add-on does not inspect actual audio tracks or verify subscriptions and availability in the viewer's country. Missing or ambiguous film identities remain excluded.

## Identity, original languages and ordering

1. Exclude missing, tentative, future and subtitle-only dates, series, reality shows and explicit Telugu originals.
2. Match movie titles or supplied aliases to Cinemeta. Check Indian origin using Cinemeta, Wikidata or the matching TMDB movie page’s structured countryOfOrigin facts, country consistency, cast when the publisher lists it, movie-year hints when available, and identity ambiguity.
3. Use Wikidata original-language metadata, or the **Original Language** field of the matching public TMDB page. Check its numeric movie ID and title. An explicit publisher label such as `Tamil to Telugu` is the final fallback. Unknown or conflicting originals stay excluded. Any confirmed Telugu original-language value causes exclusion, including bilingual Telugu originals.
   Abbreviated releases can borrow an expanded title from a different publisher only when the linked provider page has the same explicit initialism, OTT date and platform, advertises Telugu audio, and does not contradict listed cast or year evidence. The resulting movie ID must independently match at least two cast/director names from that provider. The original publisher title and the expanded identity title stay in the coverage report. A short uncorroborated title that only resolves to a film at least five years older than the OTT date is withheld unless the listing's original year or cast confirms it; genuine older releases are still eligible with evidence.
   A documented platform-page correction can resolve a known namesake collision. It must match the exact listed OTT date, platform, IMDb ID, film year, title and corroborating cast. Dhoomakethu (2026) is confirmed by Netflix's public title page as Malayalam-original with Telugu audio; the 1968 namesake cannot block that verified release. Conflicting original-language facts still cause exclusion.
4. Merge accepted listings by IMDb movie ID. Combine platforms and source links, keeping one catalog entry per film.
5. Sort newest first using the **earliest reported Telugu OTT date across accepted listings**. This avoids promoting an old film solely because a second source or platform lists a later date. This is a reported date, not independently proven first-ever availability. Differing dates for the same platform remain visible in the coverage report.
6. Download real poster images under 100 kB and serve them from this add-on's own HTTPS host. Try alternate images before using a clearly identified placeholder. A total image-source outage stops deployment.

## Automatic updates and failures

Release-date eligibility, source date-year inference, coverage windows and dated episode labels use **Asia/Kolkata (India Standard Time)**. An October 30 release becomes eligible from October 30 at 00:00 IST, even while the server or viewer is still on October 29. Audit timestamps and cache ages remain absolute UTC instants.

GitHub Actions fetches sources at **00:00, 06:00, 12:00 and 18:00 IST** and publishes static JSON and poster files through GitHub Pages. The UTC cron is `30 0,6,12,18 * * *`. Scheduled jobs and deployment can be delayed, and Stremio caches catalog responses. No manual list syncing is needed.

Each source has its own factual snapshot. If one source fails, its last successful recent rows are retained while other sources update. A failed Sacnilk page retains prior rows while reporting partial pagination. If all release sources fail, or the verified catalog is empty, publication stops and the previous deployment remains available. A publisher layout change may require a parser update; this automates normal refreshes and does not promise zero future maintenance.

Successful title searches, film metadata, Wikidata original languages and TMDB language facts are cached for seven days. Empty searches and missing Wikidata language identities retry after six hours. Transient failed lookups are cached for one hour to avoid repeatedly querying the same unavailable record; normal six-hour updates retry them. Missing country metadata can use the matching TMDB page’s explicit countryOfOrigin facts, without inferring origin from cast or language. Unknown and conflicting matches are excluded rather than guessed.

- [Source status, freshness, platform counts and limits](https://josemsd7.github.io/telugu-dub-catalog/status.json)
- [Included films, source listings, date disagreements and exclusions](https://josemsd7.github.io/telugu-dub-catalog/coverage.json)
- [Workflow runs](https://github.com/josemsd7/telugu-dub-catalog/actions/workflows/catalog.yml)

## Run locally

Requires Node.js 22+ and Python 3 with its standard library. There are no npm dependencies or API keys.

```sh
npm start
```

Use the printed manifest URL in Stremio desktop on the same computer. The process binds to `127.0.0.1` and must stay running for local use. Phone and TV devices should use hosted HTTPS.

```sh
npm test
npm run verify
npm run build
```

For a local static build, set `ADDON_BASE_URL` to the directory URL where `public/` will be served. GitHub Actions derives it from the repository name.

## Host another copy

GitHub Pages on the free plan requires a public repository. Publishing exposes the add-on code and factual catalog, not playback links or provider credentials.

1. Copy the repository into a public repository under your account.
2. Set **Settings → Pages → Source → GitHub Actions**.
3. Enable Actions and allow the workflow to write repository contents.
4. Run **Update and publish catalog** once. Later updates are automatic.

## Sources and code

- https://ottreleasemovies.com/
- https://trendraja.in/telugu-movie-ott-release-dates-2021/
- https://www.sacnilk.com/ott-movie-releases
- https://www.123telugu.com/mnews/latest-telugu-movie-theatrical-and-ott-release-dates-list.html
- https://v3-cinemeta.strem.io/
- https://www.wikidata.org/
- https://www.themoviedb.org/
- https://stremio.github.io/stremio-addon-sdk/api/requests/defineCatalogHandler.html

The code is MIT licensed. Third-party metadata and artwork retain their respective ownership and terms. Source links are provided for factual release listings. This project does not claim endorsement by the publishers or streaming platforms.


