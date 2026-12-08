# North Forbes Realty — Digital White Form Assistant

Replaces raw paper White Form photo drops in Messenger Group Chats with an R.A. 10173-compliant 4-step intake assistant for all North Forbes Realty teams (`Deca Homes Urdaneta`).

## Privacy Isolation (Separate From JC Personal Buyer Database)
- Targets a **dedicated North Forbes Team Google Sheet** (`Team_Summary` + `Team - Cassia`, `Team - Arise Shine`, `Team - Archas`, `Team - Charlie`, `Team - Dream Builder`, `Team - Jade Summit`, `Team - Jaguar`, `Team - Typhoon`, `Team - Unicorn`).
- **`Code.gs` explicitly blocks writing to JC's private `Deca Homes Urdaneta - Buyer Database` (`1D0IGql0nmFyWAhoTFuMxQQBvOXi0X7AtP4F_sBSJJeY`)**, so your `Potential Clients`, private `SC - JC Cañizares` statuses, and personal notes are never exposed to team sheets online.
- **Whole Cassia Team (`Team - Cassia`):** Only submitted White Forms (neutral `Pending Encoding` / `Pre-Qualified` status + Drive link) appear under `Team - Cassia` in the shared North Forbes Team Sheet.

## Features
- **Zero Blank Attribution:** Requires Team Name, Agency Manager (AM), and Sales Consultant (SC) before submission (`None / Direct Inquiry` requires explicit confirmation).
- **Exact `scripts/deca_encode.py` Compatibility:** Validates 12-digit Pag-IBIG MID, PH mobile (`09XXXXXXXXX` / `+639XXXXXXXXX`), email, `MM/DD/YYYY` DOB, structured address (`region_substr`, `province_substr`, `municipality_substr`, `barangay_substr`), OFW Authorized Rep, and Married Spouse fields, outputting ready-to-encode JSON.
- **Official Filled White Form PDF + JPG:** Stamps Team / AM / SC attribution cleanly onto the official Deca Gold Principal Beneficiary Form along with digital signatures.
- **R.A. 10173 Privacy & Safe GC Receipt:** Syncs directly to Google Drive (`North Forbes - White Forms`) and the matching Team tab, generating a zero-PII receipt to paste in Team GCs.

## One-Time Apps Script Setup (Isolated North Forbes Sheet)
1. Create a new Google Sheet named **`North Forbes Realty — Deca Homes White Forms`** in Google Drive.
2. Open **Extensions -> Apps Script**, replace `Code.gs` with [`apps-script/Code.gs`](apps-script/Code.gs), and save.
3. Select **`setupNorthForbesTeamSheet`** in the function dropdown and click **Run** once (grants Drive/Sheets permissions and builds `Team_Summary` + all 9 `Team - *` tabs including `Team - Cassia`).
4. Click **Deploy -> New deployment -> Web app** (Execute as: **Me**, Who has access: **Anyone**), copy the `/exec` URL, and save it in **Apps Script** settings on the site (and in `DEFAULT_NF_SCRIPT_URL` in [`app.js`](app.js) before pushing to GitHub Pages).
