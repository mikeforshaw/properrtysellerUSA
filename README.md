# PropertySeller USA

[Open the live dashboard](https://mikeforshaw.github.io/properrtysellerUSA/) · [Open the daily property list](Daily-search.md) · [Download the interactive dashboard](https://github.com/mikeforshaw/properrtysellerUSA/raw/refs/heads/main/PropertySeller-USA.html) · [Scan history](../../actions/workflows/scan.yml)

Open the downloaded HTML in a browser to search, rank, shortlist and export records. Each download contains the latest committed scan. The hosted version reads the latest deployed snapshot. Your reviews and shortlist stay in your browser on the device and origin where you entered them. Clearing site data removes them.

### Qualify an address

[Open address qualification](https://mikeforshaw.github.io/properrtysellerUSA/#qualify). Search the monitored inventory by address, city or ZIP. The daily scan checks Shelby Land Bank seller records against the parcel ID, street, city/state and ZIP. An available listing with a positive published price can prefill the review. Pending or unavailable parcels retain their status and research evidence. Published prices and reviewed contracts are labelled separately. The buyer budget is optional for screening.

For Cleveland single-family properties the screen selects up to five closed-sale candidates from the same ZIP, within 0.75 miles, within 20% of living area and within 25 years of age, sold within the prior year. It excludes flagged foreclosure candidates, nominal transfers below $10,000 and identifiable repeated multi-parcel consideration. At least three candidates are required for an estimate. Inspect the linked transfers and current condition before entering an independently reviewed value. The valuation screen does not automatically approve a target match or a contract assignment. Other markets show available source evidence and the remaining questions.

The live site uses GitHub Pages. To deploy the same dashboard on Vercel, import this existing repository with its root directory as the project root. The included vercel.json publishes public. On a vercel.app domain the dashboard checks the daily GitHub snapshot first and falls back to the deployed snapshot.

### Matching investor purchase criteria

Opportunities compares current seller terms with named buyers’ published criteria. A recorded property-specific buyer budget takes precedence and includes buyer closing costs. The Cleveland flip screen uses ReStar’s published 78% of after-repair value less repairs, then subtracts the seller price to calculate potential gross assignment fee. Its published margin already allows for ordinary holding, closing and resale costs. Memphis rental candidates must fit the published ZIP, property type, bedrooms, purchase price, rent and after-repair criteria. A broad purchase cap never counts as a property-specific offer. Missing inputs stay visible. Only signed, reviewed contracts qualify for Investor offers.

The Cleveland marketplace feed reads publicly advertised single-family fix-and-flip listings. Its prices and rehab projections are publisher estimates. Verify address, comps, condition, contract price and further assignment rights. Failed or stale feeds supply no automatic purchase price for fee screening. Research sources and buyer terms are linked on the dashboard.

### Coverage

The Shelby pilot monitors one trustee's Tennessee notices and the county land-bank layer for single-family classifications inside Memphis. Cleveland uses the city's public parcel analytics layer for flagged single-family parcels and recent corporate acquisitions. The HUD scan covers Memphis, Birmingham, Dallas, Fort Worth, Cleveland, Toledo, Columbus, Indianapolis and the Missouri sides of St. Louis and Kansas City. Geographic filters include markets with matching inventory. The Sources & markets tab also lists monitored cities with zero current results.

A foreclosure flag or auction notice is a research lead. Check the underlying proceeding, seller, title and timing. Land-bank and HUD records need confirmation with the seller. For Shelby parcels, address qualification independently checks the seller catalogue for a current asking price. A HUD inventory record alone supplies no verified asking price. Use Deal review to replace a preliminary target comparison with seller terms and an independently supported as-is value. A tax assessment, opening bid or historical transaction alone cannot qualify a record. The app searches public primary sources independently of Tranchi.

### Priority and buyer evidence

The score adds the displayed weights for source type, pilot geography, geographically matching buyer evidence, recent retrieval, documented price/value and reviewed assignment terms. It measures research priority. A location match is a starting point for testing a buyer's remaining criteria. Historical transfer amounts can cover multi-parcel purchases. The repeat-buyer feed uses corporate grantees with qualifying purchases on at least two distinct dates in the last 180 days. Confirm funding and current criteria directly.

Investor offers require a signed assignment right still within its term, title/payoff review, marketing consents and a buyer budget covering the entered contract price, assignment fee and buyer closing costs. Use the filtered CSV for internal review. The dashboard does not contact anyone.

### Daily operation

The GitHub workflow runs on the default branch at 11:17 UTC each day and on manual dispatch. The first code push also triggers it. Each source publishes its own health, last successful retrieval and edition date if available. A failed source retains its previous snapshot and is marked for review. Passed notice dates drop out. With a successful complete read, disappeared records are removed from the current list. Git history retains earlier snapshots.

Use Actions → Daily property search → Run workflow for an on-demand scan. GitHub can delay scheduled jobs. On Netlify import this repository using main and publish directory public. The live GitHub Pages site uses the gh-pages branch to open the latest dashboard from main whenever you visit. The daily Markdown list and standalone download work directly from the repository.

### Local development

Requires Python 3.11+ and lxml. From the repository root:

```sh
python -m pip install -r requirements.txt
python scripts/refresh.py
python scripts/qualify.py
python scripts/publish.py
python -m http.server 8000 --directory public
```

Open http://localhost:8000. Buyer briefs are maintained in scripts/buyer-briefs.json. Source URLs, filters and target cities are in scripts/refresh.py. Public snapshots contain property and business evidence. Keep private contracts, seller details and underwriting documents outside this public repository.
