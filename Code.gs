// वीर तेजाजी - गोदारा डेयरी फार्म
// Google Sheet Smart 2-Way Live Sync — Google Apps Script (Code.gs)
//
// Deploy करने के स्टेप:
// 1. Google Sheet खोलें -> Extensions -> Apps Script -> यह पूरा कोड पेस्ट कर Save करें।
// 2. Deploy -> New deployment -> Type: Web app
// 3. Execute as: Me | Who has access: Anyone -> Deploy कर /exec वाला URL कॉपी करें।
// 4. ऐप की "सेटिंग्स -> Smart 2-Way Live Sync" में URL पेस्ट कर "कनेक्ट / सिंक" दबाएँ।
// (यदि आप पुराना Script अपडेट कर रहे हैं तो Deploy -> Manage deployments -> Edit -> New version चुनें।)

/**
 * Google Sheet से डेटा पढ़ने (GET / JSONP) का मुख्य हैंडलर
 */
function doGet(e) {
  try {
    var sh = getSyncSheet_();
    var params = (e && e.parameter) || {};
    var code = String(params.code || '').trim().toUpperCase();
    var pin = String(params.pin || '').trim();
    var cb = String(params.callback || '').trim();

    if (!code) {
      return jsonOut_({ ok: false, error: 'MISSING_CODE' }, cb);
    }

    var lastRow = sh.getLastRow();
    if (lastRow < 2) {
      return jsonOut_({ ok: true, exists: false }, cb);
    }

    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var rowCode = String(rows[i][0] || '').trim().toUpperCase();
      if (rowCode === code) {
        var savedPin = String(rows[i][1] || '').trim();
        if (savedPin && savedPin !== pin) {
          return jsonOut_({ ok: false, error: 'WRONG_PIN' }, cb);
        }
        // कॉलम E (index 4) से आगे सभी चंक जोड़कर पूरा JSON वापस बनाएँ
        var joinedData = rows[i].slice(4).join('');
        return jsonOut_({
          ok: true,
          exists: true,
          updatedAt: Number(rows[i][2]) || 0,
          lastUpdatedBy: String(rows[i][3] || ''),
          data: joinedData
        }, cb);
      }
    }

    return jsonOut_({ ok: true, exists: false }, cb);
  } catch (err) {
    var errMsg = String(err && err.message ? err.message : err);
    var errCb = (e && e.parameter && e.parameter.callback) || '';
    return jsonOut_({ ok: false, error: errMsg }, errCb);
  }
}

/**
 * Google Sheet में डेटा सुरक्षित सेव (POST) करने का मुख्य हैंडलर
 * - LockService से दो मोबाइल एक साथ सेव करें तब भी पंक्ति खराब नहीं होती
 * - बड़े डेटा को 40,000 अक्षरों के टुकड़ों (chunks) में बाँटकर सेव करता है
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    // अधिकतम 10 सेकंड तक लॉक की प्रतीक्षा ताकि समानांतर राइट टकराएँ नहीं
    lock.waitLock(10000);

    var rawBody = (e && e.postData && e.postData.contents) || '{}';
    var p = JSON.parse(rawBody);
    var sh = getSyncSheet_();

    var code = String(p.code || '').trim().toUpperCase();
    var pin = String(p.pin || '').trim();
    var updatedAt = Number(p.updatedAt) || Date.now();
    var dev = String(p.lastUpdatedBy || '');
    var dataStr = String(p.data || '');

    if (!code) {
      return jsonOut_({ ok: false, error: 'MISSING_CODE' }, '');
    }

    // Google Sheet के एक सेल की सीमा 50,000 अक्षर होती है, इसलिए 40,000 के सुरक्षित चंक बनाए जाते हैं
    var chunks = [];
    for (var k = 0; k < dataStr.length; k += 40000) {
      chunks.push(dataStr.slice(k, k + 40000));
    }
    if (!chunks.length) {
      chunks.push('');
    }

    var rowArr = [code, pin, updatedAt, dev].concat(chunks);
    var rows = sh.getDataRange().getValues();
    var targetRow = -1;

    for (var i = 1; i < rows.length; i++) {
      var existingCode = String(rows[i][0] || '').trim().toUpperCase();
      if (existingCode === code) {
        var savedPin = String(rows[i][1] || '').trim();
        if (savedPin && savedPin !== pin) {
          return jsonOut_({ ok: false, error: 'WRONG_PIN' }, '');
        }
        targetRow = i + 1;
        break;
      }
    }

    if (targetRow === -1) {
      targetRow = sh.getLastRow() + 1;
    }

    // पहले से मौजूद अतिरिक्त पुराने चंक कॉलम साफ़ करें (यदि नया डेटा छोटा हो)
    var maxCols = Math.max(rowArr.length, sh.getLastColumn());
    if (maxCols > rowArr.length) {
      sh.getRange(targetRow, rowArr.length + 1, 1, maxCols - rowArr.length).clearContent();
    }

    // कोड और PIN कॉलम को प्लेन टेक्स्ट ('@') रखें ताकि '0123' जैसे PIN में आगे का 0 न हटे
    sh.getRange(targetRow, 1, 1, 2).setNumberFormat('@');
    sh.getRange(targetRow, 1, 1, rowArr.length).setValues([rowArr]);

    return jsonOut_({ ok: true, updatedAt: updatedAt, chunks: chunks.length }, '');
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) }, '');
  } finally {
    try {
      lock.releaseLock();
    } catch (releaseErr) {
      // लॉक पहले ही मुक्त हो चुका हो तो अनदेखा करें
    }
  }
}

/**
 * वैकल्पिक टेस्ट/सेटअप फ़ंक्शन: Apps Script एडिटर से "Run" करके DairySync शीट की जाँच कर सकते हैं
 */
function setupDairySync() {
  var sh = getSyncSheet_();
  Logger.log('DairySync तैयार है! पंक्तियाँ: ' + sh.getLastRow());
  return 'OK';
}

/**
 * DairySync शीट प्राप्त करता है या न होने पर स्वतः हेडर सहित बनाता है
 */
function getSyncSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('DairySync');
  if (!sh) {
    sh = ss.insertSheet('DairySync');
    sh.appendRow(['Code', 'PIN', 'UpdatedAt', 'DeviceId', 'Data1']);
    sh.getRange('A:B').setNumberFormat('@');
    sh.setFrozenRows(1);
  }
  return sh;
}

/**
 * JSON या सुरक्षित JSONP रिस्पॉन्स लौटाने वाला हेल्पर फ़ंक्शन
 */
function jsonOut_(obj, cb) {
  var txt = JSON.stringify(obj);
  if (cb && /^[a-zA-Z0-9_]+$/.test(cb)) {
    return ContentService
      .createTextOutput(cb + '(' + txt + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(txt)
    .setMimeType(ContentService.MimeType.JSON);
}