// वीर तेजाजी - गोदारा डेयरी फार्म
// Google Sheet Smart 2-Way Live Sync के लिए Apps Script कोड (वैकल्पिक बैकअप फाइल)
// Deploy करते समय: Select type = Web app | Execute as = Me | Who has access = Anyone

/**
 * Google Sheet से डेटा पढ़ने (GET / JSONP) का मुख्य फ़ंक्शन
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

    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim().toUpperCase() === code) {
        var savedPin = String(rows[i][1] || '').trim();
        if (savedPin && savedPin !== pin) {
          return jsonOut_({ ok: false, error: 'WRONG_PIN' }, cb);
        }
        return jsonOut_({
          ok: true,
          exists: true,
          updatedAt: Number(rows[i][2]) || 0,
          lastUpdatedBy: String(rows[i][3] || ''),
          data: rows[i].slice(4).join('')
        }, cb);
      }
    }
    return jsonOut_({ ok: true, exists: false }, cb);
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) }, (e && e.parameter && e.parameter.callback) || '');
  }
}

/**
 * Google Sheet में डेटा सुरक्षित सेव (POST) करने का मुख्य फ़ंक्शन
 * बड़े डेटा को 40,000 अक्षरों के टुकड़ों में बाँटकर सेव करता है
 */
function doPost(e) {
  try {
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

    // Google Sheet के एक सेल की सीमा 50,000 अक्षर होती है, इसलिए 40,000 के चंक बनाए जाते हैं
    var chunks = [];
    for (var k = 0; k < dataStr.length; k += 40000) {
      chunks.push(dataStr.slice(k, k + 40000));
    }
    if (!chunks.length) chunks.push('');

    var rowArr = [code, pin, updatedAt, dev].concat(chunks);
    var rows = sh.getDataRange().getValues();
    var targetRow = -1;

    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim().toUpperCase() === code) {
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

    var cols = Math.max(rowArr.length, sh.getLastColumn());
    if (cols > rowArr.length) {
      sh.getRange(targetRow, 1, 1, cols).clearContent();
    }
    sh.getRange(targetRow, 1, 1, rowArr.length).setValues([rowArr]);

    return jsonOut_({ ok: true, updatedAt: updatedAt }, '');
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) }, '');
  }
}

/**
 * DairySync शीट प्राप्त करता है या न होने पर स्वतः बनाता है
 */
function getSyncSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('DairySync');
  if (!sh) {
    sh = ss.insertSheet('DairySync');
    sh.appendRow(['Code', 'PIN', 'UpdatedAt', 'DeviceId', 'Data1']);
  }
  return sh;
}

/**
 * JSON या JSONP रिस्पॉन्स लौटाने वाला हेल्पर फ़ंक्शन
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