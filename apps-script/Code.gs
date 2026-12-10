/**
 * North Forbes Realty — Isolated White Form Assistant Apps Script
 *
 * PRIVACY ISOLATION:
 * - Binds to the dedicated North Forbes Team Google Sheet (or uses NF_TEAM_SPREADSHEET_ID).
 * - NEVER reads or writes JC's personal `Deca Homes Urdaneta - Buyer Database`
 *   (`Potential Clients`, `SC - JC Cañizares` personal statuses, or private notes).
 * - Whole Cassia team White Forms go cleanly into `Team - Cassia` (13-col Team schema).
 */

const ROOT_DRIVE_FOLDER_ID = '1fo2K_T74Ql4ILAGp88zIzlcJGxtZIug_'; // North Forbes - White Forms
const LOCKED_QUARANTINE_FOLDER_NAME = 'NF_Locked_Attempts_IT'; // Private IT folder outside shared Team Drive
const NF_TEAM_SPREADSHEET_ID = '1UrH3uXPc7TV_aWPzFz6XWmQBqQKSrRh59DJdE75jneU'; // North Forbes Realty - Deca Homes White Forms
const PRIVATE_JC_SHEET_ID = '1D0IGql0nmFyWAhoTFuMxQQBvOXi0X7AtP4F_sBSJJeY';

const TEAM_TABS = [
  'Team - Cassia',
  'Team - Arise Shine',
  'Team - Archas',
  'Team - Charlie',
  'Team - Dream Builder',
  'Team - Jade Summit',
  'Team - Jaguar',
  'Team - Typhoon',
  'Team - Unicorn'
];

const TEAM_HEADERS = [
  'ID',
  'Full Name',
  'Sales Consultant',
  'Agency Manager',
  'Phone',
  'Email',
  'Status',
  'Track',
  'Employer / Business',
  'Monthly Income',
  'Pag-IBIG MID',
  'Civil Status',
  'Tracking Code'
];

const TEAM_TAB_MAP = {
  'Team Cassia': 'Team - Cassia',
  'Team - Cassia': 'Team - Cassia',
  'AM - Rowena Comilang': 'Team - Cassia',
  'Team Jaguar': 'Team - Jaguar',
  'Team - Jaguar': 'Team - Jaguar',
  'Team Charlie': 'Team - Charlie',
  'Team - Charlie': 'Team - Charlie',
  'Team Unicorn': 'Team - Unicorn',
  'Team - Unicorn': 'Team - Unicorn',
  'Team Typhoon': 'Team - Typhoon',
  'Team Thypoon': 'Team - Typhoon',
  'Team - Typhoon': 'Team - Typhoon',
  'Team Jade Summit': 'Team - Jade Summit',
  'Team - Jade Summit': 'Team - Jade Summit',
  'Team Arise Shine': 'Team - Arise Shine',
  'Team - Arise Shine': 'Team - Arise Shine',
  'Team Dream Builder': 'Team - Dream Builder',
  'Team - Dream Builder': 'Team - Dream Builder',
  'Team Archas': 'Team - Archas',
  'Team - Archas': 'Team - Archas',
  'NONE / DIRECT INQUIRY': 'Direct Inquiry'
};

function getTargetSpreadsheet() {
  const ss = NF_TEAM_SPREADSHEET_ID
    ? SpreadsheetApp.openById(NF_TEAM_SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Bind this script to the North Forbes Team Google Sheet or set NF_TEAM_SPREADSHEET_ID.');
  }
  if (ss.getId() === PRIVATE_JC_SHEET_ID) {
    throw new Error('Blocked: North Forbes Team script must target the isolated North Forbes Sheet, not JC personal Buyer Database.');
  }
  return ss;
}

/**
 * Run ONCE inside the new North Forbes Team Google Sheet (Extensions -> Apps Script)
 * to create `Team_Summary` + all 9 clean `Team - *` tabs (including `Team - Cassia`).
 */
function setupNorthForbesTeamSheet() {
  const ss = getTargetSpreadsheet();

  let summary = ss.getSheetByName('Team_Summary');
  if (!summary) {
    summary = ss.insertSheet('Team_Summary', 0);
  }
  if (summary.getLastRow() === 0) {
    summary.appendRow(['Team Tab', 'Total White Forms', 'Pending Encoding', 'Pre-Qualified']);
    summary.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#1E3A8A').setFontColor('#FFFFFF');
    summary.setFrozenRows(1);
    const rows = TEAM_TABS.map((tab) => [
      tab,
      `=COUNTA('${tab}'!B2:B)`,
      `=COUNTIF('${tab}'!G2:G,"Pending Encoding")`,
      `=COUNTIF('${tab}'!G2:G,"*Pre-Qualified*")`
    ]);
    summary.getRange(2, 1, rows.length, 4).setValues(rows);
  }

  const colWidths = [120, 210, 185, 180, 130, 210, 200, 145, 200, 175, 145, 115, 190];

  TEAM_TABS.forEach((tabName) => {
    let sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }
    const firstCell = sheet.getLastRow() > 0 ? String(sheet.getRange(1, 1).getValue() || '').trim() : '';
    const secondCell = sheet.getLastRow() > 1 ? String(sheet.getRange(2, 1).getValue() || '').trim() : '';
    if (sheet.getLastRow() === 0 || (firstCell === 'Timestamp') || (/^Column\s*1$/i.test(firstCell) && secondCell === 'ID') || (tabName === 'Team - Cassia' && sheet.getLastRow() <= 2 && !secondCell.startsWith('DHU-'))) {
      const idx = sheet.getIndex();
      ss.deleteSheet(sheet);
      sheet = ss.insertSheet(tabName, Math.max(1, idx - 1));
      sheet.getRange(1, 1, 1, TEAM_HEADERS.length).setValues([TEAM_HEADERS]);
      sheet.getRange(1, 1, 1, TEAM_HEADERS.length).setFontWeight('bold').setBackground('#1E6B3E').setFontColor('#FFFFFF').setVerticalAlignment('middle');
      sheet.setRowHeight(1, 26);
    }
    sheet.setFrozenRows(1);
    colWidths.forEach((w, idx) => sheet.setColumnWidth(idx + 1, w));
  });
  refreshSummaryFormulas(ss);
  if (summary) {
    [180, 145, 145, 145].forEach((w, idx) => summary.setColumnWidth(idx + 1, w));
  }
}

function refreshSummaryFormulas(ss) {
  const summary = ss.getSheetByName('Team_Summary');
  if (!summary) return;
  const rows = TEAM_TABS.map((tab) => [
    tab,
    `=COUNTA('${tab}'!B2:B)`,
    `=COUNTIF('${tab}'!G2:G,"Pending Encoding")`,
    `=COUNTIF('${tab}'!G2:G,"*Pre-Qualified*")`
  ]);
  summary.getRange(2, 1, rows.length, 4).setValues(rows);
}

function normalizeTeamName(rawTeam) {
  const t = String(rawTeam || '').trim();
  if (!t) return '';
  if (TEAM_TAB_MAP[t]) return TEAM_TAB_MAP[t];
  if (/^NONE\s*\/\s*DIRECT INQUIRY$/i.test(t)) return 'Direct Inquiry';
  if (/^Team\s+/i.test(t) && !/^Team\s*-\s*/i.test(t)) {
    return t.replace(/^Team\s+/i, 'Team - ');
  }
  return t;
}

function doGet() {
  const ss = getTargetSpreadsheet();
  return jsonResponse({
    ok: true,
    service: 'North Forbes White Form Assistant Webhook (Isolated Team Sheet)',
    version: '2.2',
    spreadsheetId: ss.getId(),
    driveFolderId: ROOT_DRIVE_FOLDER_ID
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let hasLock = false;
  try {
    try {
      hasLock = lock.tryLock(25000);
    } catch (_) {}

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Empty POST payload.' });
    }

    const data = JSON.parse(e.postData.contents);

    if (data.action === 'testPing') {
      const ss = getTargetSpreadsheet();
      return jsonResponse({
        ok: true,
        message: 'Connected to isolated North Forbes Team Sheet!',
        spreadsheetId: ss.getId(),
        driveFolderId: ROOT_DRIVE_FOLDER_ID
      });
    }

    if (data.action === 'syncCassiaTeam') {
      return syncCassiaTeamFromPersonal();
    }

    if (data.sheet_name && Array.isArray(data.updates)) {
      return handleBatchSheetUpdate(data.sheet_name, data.updates);
    }

    return handleWhiteFormSubmission(data);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  } finally {
    if (hasLock) {
      try {
        lock.releaseLock();
      } catch (_) {}
    }
  }
}

function getOrCreateFolder(parentFolder, folderName) {
  const it = parentFolder.getFoldersByName(folderName);
  return it.hasNext() ? it.next() : parentFolder.createFolder(folderName);
}

function getPrivateQuarantineRoot() {
  const root = DriveApp.getRootFolder();
  return getOrCreateFolder(root, LOCKED_QUARANTINE_FOLDER_NAME);
}

function isPqLockedStatus(rawStatus) {
  const low = String(rawStatus || '').toLowerCase();
  return low.includes('pre-qualified') || low.includes('prequalified') || low.includes('reserved');
}

function normalizeMatchName(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function findLockedNorthForbesBuyer(ss, data, buyerName) {
  const targetNormName = normalizeMatchName(buyerName);
  const cleanMid = String(data.pagibigMid || '').replace(/\D/g, '');
  const cleanPhone10 = String(data.phone || '').replace(/\D/g, '').slice(-10);
  const tabsToScan = TEAM_TABS.concat(['Direct Inquiry']);

  for (let t = 0; t < tabsToScan.length; t++) {
    const sh = ss.getSheetByName(tabsToScan[t]);
    if (!sh || sh.getLastRow() < 2) continue;
    const lastCol = Math.max(1, sh.getLastColumn());
    const vals = sh.getRange(1, 1, sh.getLastRow(), lastCol).getValues();
    const hdr = vals[0].map((h) => String(h || '').trim().toLowerCase());
    const idx = (cands) => {
      for (let i = 0; i < cands.length; i++) {
        const p = hdr.indexOf(cands[i]);
        if (p !== -1) return p;
      }
      return -1;
    };
    const cName = idx(['full name', 'buyer name']);
    const cSc = idx(['sales consultant', 'sc']);
    const cAm = idx(['agency manager', 'am']);
    const cPhone = idx(['phone', 'mobile', 'contact']);
    const cStatus = idx(['status']);
    const cMid = idx(['pag-ibig mid', 'pagibig mid', 'mid']);
    if (cStatus === -1) continue;

    for (let r = 1; r < vals.length; r++) {
      const row = vals[r];
      const rName = cName !== -1 ? normalizeMatchName(row[cName]) : '';
      const rMid = cMid !== -1 ? String(row[cMid] || '').replace(/\D/g, '') : '';
      const rPhone10 = cPhone !== -1 ? String(row[cPhone] || '').replace(/\D/g, '').slice(-10) : '';
      const matched =
        (targetNormName && rName === targetNormName) ||
        (cleanMid.length === 12 && rMid === cleanMid) ||
        (cleanPhone10.length === 10 && rPhone10 === cleanPhone10);

      if (matched && isPqLockedStatus(row[cStatus])) {
        return {
          isLocked: true,
          team: tabsToScan[t],
          rowIndex: r + 1,
          status: String(row[cStatus] || '').trim(),
          sc: cSc !== -1 ? String(row[cSc] || '').trim() : '',
          am: cAm !== -1 ? String(row[cAm] || '').trim() : ''
        };
      }
    }
  }
  return null;
}

function archiveOldFilesInBuyerFolder(buyerFolder, stampStr) {
  const filesToArchive = [];
  const oldFiles = buyerFolder.getFiles();
  while (oldFiles.hasNext()) {
    filesToArchive.push(oldFiles.next());
  }
  if (filesToArchive.length === 0) return;

  const dupFolder = getOrCreateFolder(buyerFolder, 'Duplicates');
  for (let i = 0; i < filesToArchive.length; i++) {
    const f = filesToArchive[i];
    const oldName = f.getName();
    if (oldName.indexOf('[OLD') !== 0) {
      f.setName('[OLD ' + stampStr + '] ' + oldName);
    }
    f.moveTo(dupFolder);
  }
}

function findTeamBuyerFolder(teamFolder, fullName) {
  const parts = String(fullName || '').toUpperCase().split(',');
  const surname = (parts[0] || '').trim();
  const firstToken = (parts[1] || '').trim().split(/\s+/)[0] || '';
  if (!surname) return null;

  const folders = teamFolder.getFolders();
  while (folders.hasNext()) {
    const f = folders.next();
    const rawName = f.getName().toUpperCase().replace(/^[QF]-/, '').trim();
    if (rawName.indexOf(surname) === 0 && (!firstToken || rawName.indexOf(firstToken) !== -1)) {
      return f;
    }
  }
  return null;
}

function upsertKeyLine(text, label, value) {
  const padded = (label + '              ').slice(0, 14) + ': ' + value;
  const re = new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:.*$', 'im');
  if (re.test(text)) {
    return text.replace(re, padded);
  }
  return text.replace(/(={10,}\n)/, '$1' + padded + '\n');
}

function syncBuyerFolderStatusAndTracking(teamFolder, fullName, rawStatus, trackingCode) {
  const buyerFolder = findTeamBuyerFolder(teamFolder, fullName);
  if (!buyerFolder) return;

  const low = String(rawStatus || '').toLowerCase();
  const isPq = isPqLockedStatus(rawStatus);
  const isFail = low.includes('issue') || low.includes('over-ceiling') || low.includes('ceiling') || low.includes('fail') || low.includes('stl') || low.includes('mid');

  const pqStatusLabel = isPq
    ? 'PRE-QUALIFIED (PQ)'
    : (isFail ? 'NOT PQ (' + String(rawStatus || '').trim().toUpperCase() + ')' : 'PENDING ENCODING');

  const baseName = buyerFolder.getName().replace(/^[QF]-/i, '');
  const desiredName = isPq ? 'Q-' + baseName : (isFail ? 'F-' + baseName : baseName);
  if (buyerFolder.getName() !== desiredName) {
    buyerFolder.setName(desiredName);
  }

  const files = buyerFolder.getFilesByName('buyer-details.txt');
  const existingFiles = [];
  while (files.hasNext()) existingFiles.push(files.next());
  if (existingFiles.length > 0) {
    let txt = existingFiles[0].getBlob().getDataAsString();
    txt = upsertKeyLine(txt, 'PQ Status', pqStatusLabel);
    if (trackingCode) {
      txt = upsertKeyLine(txt, '4PH Tracking', trackingCode);
    }
    existingFiles[0].setContent(txt);
    for (let i = 1; i < existingFiles.length; i++) {
      existingFiles[i].setTrashed(true);
    }
  }
}

function handleWhiteFormSubmission(data) {
  const rawTeam = String(data.team || '').trim();
  const buyerName = String(data.buyerName || '').trim().toUpperCase();
  const scName = String(data.scName || '').trim().toUpperCase();
  const amName = String(data.amName || '').trim().toUpperCase();
  const directConfirmed = Boolean(data.directInquiryConfirmed);

  if (!rawTeam || !buyerName) {
    return jsonResponse({ ok: false, error: 'Missing required team or buyerName.' });
  }
  if (!directConfirmed && (!scName || !amName)) {
    return jsonResponse({ ok: false, error: 'Missing required Agency Manager (amName) or Sales Consultant (scName).' });
  }

  const normalizedTab = normalizeTeamName(rawTeam);
  const dateStr = Utilities.formatDate(new Date(), 'Asia/Manila', 'yyyy-MM-dd');
  const stampStr = Utilities.formatDate(new Date(), 'Asia/Manila', 'yyyy-MM-dd_HHmm');
  const ss = getTargetSpreadsheet();

  // 0. Cross-Team Anti-Poaching PQ Lock (Pre-Qualified / Reserved only — no waitlist)
  const lockedInfo = findLockedNorthForbesBuyer(ss, data, buyerName);
  if (lockedInfo && lockedInfo.isLocked) {
    try {
      const qRoot = getPrivateQuarantineRoot();
      const attemptFolder = getOrCreateFolder(qRoot, buyerName + ' (' + stampStr + ')');
      if (data.fileBase64) {
        const extL = data.fileExt || 'pdf';
        const mimeL = data.mimeType || (extL === 'pdf' ? MimeType.PDF : MimeType.JPEG);
        attemptFolder.createFile(Utilities.newBlob(Utilities.base64Decode(data.fileBase64), mimeL, 'BLOCKED_' + stampStr + '.' + extL));
      }
      attemptFolder.createFile(Utilities.newBlob(
        [
          'LOCKED PQ RE-SUBMISSION BLOCKED',
          'Timestamp      : ' + stampStr,
          'Buyer          : ' + buyerName,
          'Existing Team  : ' + lockedInfo.team,
          'Existing Status: ' + lockedInfo.status,
          'Existing AM/SC : ' + lockedInfo.am + ' / ' + lockedInfo.sc,
          'Attempted Team : ' + normalizedTab,
          'Attempted AM/SC: ' + amName + ' / ' + scName,
          'Attempted MID  : ' + (data.pagibigMid || 'N/A'),
          'Attempted Phone: ' + (data.phone || 'N/A')
        ].join('\n'),
        MimeType.PLAIN_TEXT,
        'ATTEMPT-LOG-' + stampStr + '.txt'
      ));
    } catch (_) {}

    return jsonResponse({
      ok: false,
      status: 'locked',
      isLocked: true,
      lockedTeam: lockedInfo.team,
      existingStatus: lockedInfo.status,
      message: 'Locked: ' + buyerName + ' is already ' + lockedInfo.status + ' under ' + lockedInfo.team + ' (AM: ' + (lockedInfo.am || 'N/A') + ' | SC: ' + (lockedInfo.sc || 'N/A') + '). Contact IT / Broker to update.'
    });
  }

  const rootFolder = DriveApp.getFolderById(ROOT_DRIVE_FOLDER_ID);

  // 1. Find or create Team folder inside North Forbes - White Forms
  const teamFolder = getOrCreateFolder(rootFolder, normalizedTab);

  // 2. Find or create flat Buyer folder: SURNAME, FIRSTNAME (YYYY-MM-DD) (ignores Q-/F- prefix)
  const enc = data.encodeJson || null;
  const surname = enc && enc.last_name ? String(enc.last_name).toUpperCase().trim() : buyerName.split(',')[0].trim();
  const firstName = enc && enc.first_name ? String(enc.first_name).toUpperCase().trim() : (buyerName.split(',')[1] || '').trim();
  const folderPrefix = (surname + ', ' + firstName).trim();

  let buyerFolder = findTeamBuyerFolder(teamFolder, folderPrefix);
  const isDuplicate = buyerFolder !== null;
  if (!buyerFolder) {
    buyerFolder = teamFolder.createFolder(`${folderPrefix} (${dateStr})`);
  } else {
    archiveOldFilesInBuyerFolder(buyerFolder, stampStr);
  }

  // 3. Save White Form PDF/JPG (Only White Form + buyer-details.txt visible to Viewer teams)
  let fileUrl = '';
  let savedName = '';
  if (data.fileBase64) {
    const ext = data.fileExt || (data.fileName && data.fileName.includes('.') ? data.fileName.split('.').pop() : 'pdf');
    const mimeType = data.mimeType || (ext === 'pdf' ? MimeType.PDF : MimeType.JPEG);
    const cleanBuyer = buyerName.replace(/[^A-Z0-9\s-]/g, '').trim().replace(/\s+/g, '_');
    savedName = `NF_WhiteForm_${normalizedTab.replace(/[^A-Za-z0-9]/g, '')}_${cleanBuyer}_${stampStr}.${ext}`;
    const blob = Utilities.newBlob(Utilities.base64Decode(data.fileBase64), mimeType, savedName);
    const file = buyerFolder.createFile(blob);
    fileUrl = file.getUrl();
  }

  // 4. Save clean buyer-details.txt (includes PQ Status & 4PH Tracking placeholders)
  const summaryLines = [
    'NORTH FORBES REALTY — DECA HOMES URDANETA (4PH WHITE FORM)',
    '==========================================================',
    'PQ Status     : PENDING ENCODING',
    '4PH Tracking  : PENDING',
    'Submitted     : ' + stampStr,
    'Team          : ' + normalizedTab,
    'Agency Mgr    : ' + (amName || 'NONE / DIRECT INQUIRY'),
    'Sales Cons.   : ' + (scName || 'NONE / DIRECT INQUIRY'),
    'SC Contact    : ' + (data.scContact || 'N/A'),
    'Buyer Name    : ' + buyerName,
    'Pag-IBIG MID  : ' + (data.pagibigMid || 'N/A'),
    'Mobile        : ' + (data.phone || 'N/A'),
    'Email         : ' + (data.email || 'N/A'),
    'Monthly Income: ' + (data.monthlyIncome || 'N/A'),
    'Track         : ' + (data.track || 'N/A'),
    'Employer      : ' + (data.employer || 'N/A'),
    'Civil Status  : ' + (data.civilStatus || 'N/A'),
    'Address       : ' + (data.fullAddress || 'N/A'),
    'Drive Form    : ' + (fileUrl || 'N/A')
  ].join('\n');
  buyerFolder.createFile(Utilities.newBlob(summaryLines, MimeType.PLAIN_TEXT, 'buyer-details.txt'));

  // 5. Header-Aware Upsert into isolated North Forbes Team Sheet tab
  let sheet = ss.getSheetByName(normalizedTab) || ss.getSheetByName(rawTeam);
  if (!sheet) {
    sheet = ss.insertSheet(normalizedTab);
    sheet.appendRow(TEAM_HEADERS);
    sheet.getRange(1, 1, 1, TEAM_HEADERS.length).setFontWeight('bold').setBackground('#1E3A8A').setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }

  const lastCol = Math.max(1, sheet.getLastColumn());
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h || '').trim());
  const hLower = headers.map((h) => h.toLowerCase());
  const findCol = (candidates) => {
    for (let i = 0; i < candidates.length; i++) {
      const idx = hLower.indexOf(candidates[i].toLowerCase());
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const colId = findCol(['id', 'buyer id']);
  const colName = findCol(['full name', 'buyer name']);
  const colSc = findCol(['sales consultant', 'sc']);
  const colAm = findCol(['agency manager', 'am']);
  const colPhone = findCol(['phone', 'mobile', 'contact']);
  const colEmail = findCol(['email']);
  const colStatus = findCol(['status']);
  const colTrack = findCol(['track']);
  const colEmployer = findCol(['employer / business', 'employer / source', 'employer']);
  const colIncome = findCol(['monthly income (php)', 'monthly income', 'income']);
  const colMid = findCol(['pag-ibig mid', 'pagibig mid', 'mid']);
  const colCivil = findCol(['civil status', 'marital status']);
  const colTracking = findCol(['4ph tracking code', 'tracking code', 'drive link']);

  const lastRow = sheet.getLastRow();
  let existingRowIdx = -1;
  const normName = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const targetNormName = normName(buyerName);
  const cleanMid = String(data.pagibigMid || '').replace(/\D/g, '');
  const cleanPhone10 = String(data.phone || '').replace(/\D/g, '').slice(-10);
  if (lastRow > 1) {
    const allRows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (let i = 0; i < allRows.length; i++) {
      const rNormName = colName !== -1 ? normName(allRows[i][colName]) : '';
      const rMid = colMid !== -1 ? String(allRows[i][colMid] || '').replace(/\D/g, '') : '';
      const rPhone10 = colPhone !== -1 ? String(allRows[i][colPhone] || '').replace(/\D/g, '').slice(-10) : '';
      if (
        (targetNormName && rNormName === targetNormName) ||
        (cleanMid.length === 12 && rMid === cleanMid) ||
        (cleanPhone10.length === 10 && rPhone10 === cleanPhone10)
      ) {
        existingRowIdx = i + 2;
        break;
      }
    }
  }

  const teamCode = normalizedTab.replace(/^Team\s*-\s*/i, '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'NF';
  const existingRow = existingRowIdx !== -1 ? sheet.getRange(existingRowIdx, 1, 1, lastCol).getValues()[0] : new Array(lastCol).fill('');
  const rowId =
    (colId !== -1 && String(existingRow[colId] || '').trim()) ||
    `DHU-${teamCode}-${String(Math.max(1, lastRow)).padStart(3, '0')}`;

  const rowValues = existingRow.slice();
  const setField = (idx, val, preserveIfSet) => {
    if (idx === -1) return;
    if (preserveIfSet && String(rowValues[idx] || '').trim()) return;
    rowValues[idx] = val;
  };

  setField(colId, rowId, true);
  setField(colName, buyerName, false);
  setField(colSc, scName || 'NONE / DIRECT INQUIRY', false);
  setField(colAm, amName || 'NONE / DIRECT INQUIRY', false);
  setField(colPhone, data.phone || '', false);
  setField(colEmail, data.email || '', false);
  setField(colStatus, 'Pending Encoding', true);
  setField(colTrack, data.track || '', false);
  setField(colEmployer, data.employer || '', false);
  setField(colIncome, Number(data.monthlyIncome || 0) || '', false);
  setField(colMid, String(data.pagibigMid || ''), false);
  setField(colCivil, data.civilStatus || '', false);
  setField(colTracking, fileUrl || buyerFolder.getUrl(), false);

  let targetRow = existingRowIdx;
  if (existingRowIdx !== -1) {
    sheet.getRange(existingRowIdx, 1, 1, lastCol).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
    targetRow = sheet.getLastRow();
  }

  if (colPhone !== -1) sheet.getRange(targetRow, colPhone + 1).setNumberFormat('@');
  if (colIncome !== -1) sheet.getRange(targetRow, colIncome + 1).setNumberFormat('"₱"#,##0.00');
  if (colMid !== -1) sheet.getRange(targetRow, colMid + 1).setNumberFormat('@');

  return jsonResponse({
    ok: true,
    rowId: rowId,
    sheetTab: sheet.getName(),
    isDuplicate: isDuplicate,
    savedName: savedName,
    fileUrl: fileUrl,
    folderUrl: buyerFolder.getUrl()
  });
}

function handleBatchSheetUpdate(sheetName, updates) {
  const ss = getTargetSpreadsheet();
  const sheet = ss.getSheetByName(normalizeTeamName(sheetName)) || ss.getSheetByName(sheetName);
  if (!sheet) {
    return jsonResponse({ ok: false, error: 'Sheet tab not found: ' + sheetName });
  }
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) {
    return jsonResponse({ ok: false, error: 'No rows in sheet.' });
  }
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const colMap = {};
  for (let c = 0; c < headers.length; c++) {
    const h = String(headers[c] || '').trim().toLowerCase();
    if (h) colMap[h] = c + 1;
  }
  const idCol = colMap['id'] || colMap['buyer id'] || 1;
  const ids = sheet.getRange(2, idCol, lastRow - 1, 1).getValues().map((r) => String(r[0] || '').trim().toUpperCase());
  const applied = [];
  const missing = [];

  const nameCol = colMap['full name'] || colMap['buyer name'] || 2;
  const statusCol = colMap['status'] || 0;
  const trackingCol = colMap['tracking code'] || colMap['4ph tracking code'] || 0;
  const rootFolder = DriveApp.getFolderById(ROOT_DRIVE_FOLDER_ID);
  const teamFolderIt = rootFolder.getFoldersByName(sheet.getName());
  const teamFolder = teamFolderIt.hasNext() ? teamFolderIt.next() : null;

  updates.forEach((u) => {
    const targetId = String(u.id || '').trim().toUpperCase();
    const rowOffset = ids.indexOf(targetId);
    if (!targetId || rowOffset === -1 || !u.fields) {
      missing.push(targetId || '(blank)');
      return;
    }
    const rowIdx = rowOffset + 2;
    Object.keys(u.fields).forEach((k) => {
      const colIdx = colMap[String(k).trim().toLowerCase()];
      if (colIdx > 0) {
        const cell = sheet.getRange(rowIdx, colIdx);
        const val = u.fields[k];
        if (typeof val === 'string' && /^\d{12}$/.test(val.replace(/-/g, ''))) {
          cell.setNumberFormat('@');
        }
        cell.setValue(val);
      }
    });
    if (teamFolder && nameCol > 0) {
      const fullName = String(sheet.getRange(rowIdx, nameCol).getValue() || '').trim();
      const latestStatus = statusCol > 0 ? String(sheet.getRange(rowIdx, statusCol).getValue() || '').trim() : '';
      const latestTrack = trackingCol > 0 ? extractTrackingCode(sheet.getRange(rowIdx, trackingCol).getValue()) : '';
      try {
        syncBuyerFolderStatusAndTracking(teamFolder, fullName, latestStatus, latestTrack);
      } catch (_) {}
    }
    applied.push(targetId);
  });

  return jsonResponse({ ok: true, sheetTab: sheet.getName(), updated: applied.length, applied: applied, missing: missing });
}

function sanitizeTeamStatus(rawStatus) {
  const s = String(rawStatus || '').trim();
  const low = s.toLowerCase();
  if (!s) return 'Pending Encoding';
  if (low.includes('reserved')) return 'Reserved';
  if (low.includes('pre-qualified') || low.includes('prequalified') || low.includes('qualified')) return '(1) Pre-Qualified';
  if (low.includes('over-ceiling') || low.includes('over 34k') || low.includes('ceiling')) return 'Over-Ceiling';
  if (low.includes('pag-ibig') || low.includes('mid') || low.includes('stl') || low.includes('fail') || low.includes('arrears') || low.includes('block')) {
    return 'Pag-IBIG Issue';
  }
  return 'Pending Encoding';
}

function extractTrackingCode(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return '';
  const m4ph = txt.match(/4PH[A-Z0-9]{6,}/i);
  if (m4ph) return m4ph[0].toUpperCase();
  const mDrive = txt.match(/https:\/\/drive\.google\.com\/[^\s,;]+/i);
  if (mDrive) return mDrive[0];
  return '';
}

function syncCassiaTeamFromPersonal() {
  const nfSs = getTargetSpreadsheet();
  const jcSs = SpreadsheetApp.openById(PRIVATE_JC_SHEET_ID);
  const colWidths = [120, 210, 185, 180, 130, 210, 200, 145, 200, 175, 145, 115, 190];

  // Preserve any direct North Forbes Team - Cassia portal submissions first
  const existingCassia = nfSs.getSheetByName('Team - Cassia');
  const rowsByKey = {};
  const orderedKeys = [];

  const upsertRow = (rowObj) => {
    const cleanName = String(rowObj.fullName || '').trim().toUpperCase();
    if (!cleanName || cleanName.includes('TEST_CONNECTION')) return;
    const cleanId = String(rowObj.id || '').trim().toUpperCase();
    const cleanEmail = String(rowObj.email || '').trim().toUpperCase();
    const key = cleanId ? 'ID:' + cleanId : (cleanEmail ? 'NAME:' + cleanName + '|' + cleanEmail : 'NAME:' + cleanName);
    if (!rowsByKey[key]) orderedKeys.push(key);
    rowsByKey[key] = rowObj;
  };

  if (existingCassia && existingCassia.getLastRow() > 1) {
    const exVals = existingCassia.getDataRange().getValues();
    const hdr = exVals[0].map((h) => String(h || '').trim().toLowerCase());
    if (hdr.indexOf('full name') !== -1) {
      const idx = (k) => hdr.indexOf(k);
      for (let r = 1; r < exVals.length; r++) {
        const row = exVals[r];
        const exId = String(row[idx('id')] || '').trim().toUpperCase();
        // Only preserve direct North Forbes portal submissions (DHU-CAS-*); JC/Rowena rows sync fresh below
        if (!exId.startsWith('DHU-CAS-')) continue;
        upsertRow({
          id: row[idx('id')] || '',
          fullName: row[idx('full name')] || '',
          sc: row[idx('sales consultant')] || '',
          am: row[idx('agency manager')] || '',
          phone: row[idx('phone')] || '',
          email: row[idx('email')] || '',
          status: row[idx('status')] || 'Pending Encoding',
          track: row[idx('track')] || '',
          employer: row[idx('employer / business')] || '',
          income: row[idx('monthly income')] || '',
          mid: row[idx('pag-ibig mid')] || '',
          civil: row[idx('civil status')] || '',
          tracking: row[idx('tracking code')] || ''
        });
      }
    }
  }

  // Pull JC clients (SC - JC Cañizares) — excludes Potential Clients & private Notes
  const jcSheet = jcSs.getSheetByName('SC - JC Cañizares');
  if (jcSheet && jcSheet.getLastRow() > 1) {
    const jcVals = jcSheet.getDataRange().getValues();
    const jh = jcVals[0].map((h) => String(h || '').trim().toLowerCase());
    const ji = (cands) => {
      for (let i = 0; i < cands.length; i++) {
        const p = jh.indexOf(cands[i]);
        if (p !== -1) return p;
      }
      return -1;
    };
    for (let r = 1; r < jcVals.length; r++) {
      const row = jcVals[r];
      const fullName = String(row[ji(['full name'])] || '').trim();
      if (!fullName) continue;
      upsertRow({
        id: String(row[ji(['id'])] || '').trim() || ('DHU-CAS-' + String(r).padStart(3, '0')),
        fullName: fullName.toUpperCase(),
        sc: String(row[ji(['sales consultant'])] || 'John Edcee Cañizares').trim(),
        am: String(row[ji(['agency manager'])] || 'Rowena Comilang').trim(),
        phone: String(row[ji(['phone'])] || '').trim(),
        email: String(row[ji(['email'])] || '').trim(),
        status: sanitizeTeamStatus(row[ji(['status'])]),
        track: String(row[ji(['track'])] || '').trim(),
        employer: String(row[ji(['employer / source', 'employer / business', 'employer'])] || '').trim(),
        income: Number(row[ji(['monthly income', 'monthly income (php)'])] || 0) || '',
        mid: String(row[ji(['pag-ibig mid'])] || '').trim(),
        civil: String(row[ji(['civil status'])] || '').trim(),
        tracking: extractTrackingCode(row[ji(['notes', 'tracking code'])])
      });
    }
  }

  // Pull Rowena clients (AM - Rowena Comilang)
  const amSheet = jcSs.getSheetByName('AM - Rowena Comilang');
  if (amSheet && amSheet.getLastRow() > 1) {
    const amVals = amSheet.getDataRange().getValues();
    const ah = amVals[0].map((h) => String(h || '').trim().toLowerCase());
    const ai = (cands) => {
      for (let i = 0; i < cands.length; i++) {
        const p = ah.indexOf(cands[i]);
        if (p !== -1) return p;
      }
      return -1;
    };
    for (let r = 1; r < amVals.length; r++) {
      const row = amVals[r];
      const fullName = String(row[ai(['full name'])] || '').trim();
      if (!fullName) continue;
      upsertRow({
        id: String(row[ai(['id'])] || '').trim() || ('DHU-AM-' + String(r).padStart(3, '0')),
        fullName: fullName.toUpperCase(),
        sc: String(row[ai(['sales consultant'])] || '').trim(),
        am: String(row[ai(['agency manager'])] || 'Rowena Comilang').trim(),
        phone: String(row[ai(['phone'])] || '').trim(),
        email: String(row[ai(['email'])] || '').trim(),
        status: sanitizeTeamStatus(row[ai(['status'])]),
        track: String(row[ai(['track'])] || '').trim(),
        employer: String(row[ai(['employer / business', 'employer / source', 'employer'])] || '').trim(),
        income: Number(row[ai(['monthly income (php)', 'monthly income'])] || 0) || '',
        mid: String(row[ai(['pag-ibig mid'])] || '').trim(),
        civil: String(row[ai(['civil status'])] || '').trim(),
        tracking: extractTrackingCode(row[ai(['tracking code', '4ph tracking code', 'notes'])])
      });
    }
  }

  // Recreate Team - Cassia cleanly (kills Table2 blue header permanently)
  if (existingCassia) nfSs.deleteSheet(existingCassia);
  const cassiaSheet = nfSs.insertSheet('Team - Cassia', 1);
  cassiaSheet.getRange(1, 1, 1, TEAM_HEADERS.length).setValues([TEAM_HEADERS]);
  cassiaSheet.getRange(1, 1, 1, TEAM_HEADERS.length)
    .setFontWeight('bold')
    .setBackground('#1E6B3E')
    .setFontColor('#FFFFFF')
    .setVerticalAlignment('middle');
  cassiaSheet.setRowHeight(1, 26);
  cassiaSheet.setFrozenRows(1);
  colWidths.forEach((w, idx) => cassiaSheet.setColumnWidth(idx + 1, w));

  const outRows = orderedKeys.map((k) => {
    const o = rowsByKey[k];
    return [
      o.id, o.fullName, o.sc, o.am, o.phone, o.email,
      o.status, o.track, o.employer, o.income, o.mid, o.civil, o.tracking
    ];
  });

  if (outRows.length > 0) {
    const range = cassiaSheet.getRange(2, 1, outRows.length, TEAM_HEADERS.length);
    range.setValues(outRows);
    range.setFontFamily('Arial').setFontSize(9).setVerticalAlignment('middle');
    cassiaSheet.getRange(2, 5, outRows.length, 1).setNumberFormat('@');
    cassiaSheet.getRange(2, 10, outRows.length, 1).setNumberFormat('"₱"#,##0.00');
    cassiaSheet.getRange(2, 11, outRows.length, 1).setNumberFormat('@');
    cassiaSheet.setRowHeights(2, outRows.length, 21);
  }
  refreshSummaryFormulas(nfSs);

  return jsonResponse({ ok: true, sheetTab: 'Team - Cassia', syncedCount: outRows.length });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
