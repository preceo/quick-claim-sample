/* =========================================================================
   한번에 보험금 청구서 만들기 · 손해보험 샘플 (KB · DB)
   - 서버 없이 브라우저 안에서만 동작합니다. 입력값은 어디로도 전송되지 않습니다.
   - PDF 좌표는 기존 클레임메이트에 실측·검증되어 있던 KB손해보험(인보험用)·
     DB손해보험 표준 양식 좌표를 그대로 참조했습니다(읽기 전용 참조).
   ========================================================================= */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ----------------------------- 값 도우미 ----------------------------- */
  function digitsOnly(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1), dd = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (dd.length < 2 ? '0' + dd : dd);
  }
  function prettyRrn(v) {
    var d = digitsOnly(v);
    if (d.length === 13) return d.slice(0, 6) + '-' + d.slice(6);
    return String(v || '').trim();
  }
  function formatPhoneKR(v) {
    var d = digitsOnly(v);
    if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.length === 10) {
      if (d.slice(0, 2) === '02') return d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6);
      return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    }
    return String(v || '').trim();
  }
  function ymdDot(iso) { return (iso || '').replace(/-/g, '.'); }
  function fitSize(font, text, size, maxWidth) {
    if (!maxWidth) return size;
    var s = size;
    while (s > 5 && font.widthOfTextAtSize(text, s) > maxWidth) s -= 0.2;
    return s;
  }
  function wrapText(font, text, size, maxWidth) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [], cur = '';
    words.forEach(function (w) {
      var next = cur ? cur + ' ' + w : w;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) { cur = next; return; }
      if (cur) lines.push(cur);
      if (font.widthOfTextAtSize(w, size) > maxWidth) {
        var chunk = '';
        Array.from(w).forEach(function (ch) {
          if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth) { if (chunk) lines.push(chunk); chunk = ch; }
          else chunk += ch;
        });
        cur = chunk;
      } else cur = w;
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function safeFile(s) { return String(s || '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim(); }

  /* ----------------------------- 양식 정의 ----------------------------- */
  /* 원점은 페이지 좌상단(1/72인치, A4 595.28 x 841.89). pdf-lib에서는 y' = pageHeight - y.
     page 값은 0부터 시작하며, 합본(all-forms.pdf)에서는 allOffset 을 더해 씁니다. */
  var TPL = {
    kb: {
      id: 'kb', label: 'KB손해', insurer: 'KB손해보험',
      file: 'templates/kb_claim.pdf', allOffset: 0, first: 0, last: 3,
      checkCenter: true, checkSize: 12, signerOnSeparate: 'claimant',
      fields: {
        name: { x: 112.0, y: 110.2, size: 13, maxWidth: 62 },
        rrn: {
          type: 'digits', from: 'rrn', size: 13, y: 110.2,
          centers: [237.2, 261.6, 286.2, 310.6, 335.4, 360.2, 398.6, 423.6, 448.2, 473.0, 497.8, 522.6, 546.8]
        },
        contractorName: { x: 112.0, y: 198.6, size: 13, maxWidth: 62 },
        contractorRrn: {
          type: 'digits', from: 'contractorRrn', size: 13, y: 196.0,
          centers: [238.8, 263.4, 287.8, 312.4, 337.2, 360.3, 400.6, 425.3, 450.0, 474.8, 499.6, 524.1, 547.0]
        },
        recipientPhone: {
          type: 'digits', from: 'recipientPhone', size: 13, y: 256.4,
          centers: [139.5, 162.7, 187.5, 231.6, 254.8, 279.6, 304.2, 347.4, 370.7, 395.4, 420.0]
        },
        phone: {
          type: 'digits', from: 'phone', size: 13, y: 140.6,
          centers: [139.5, 162.7, 187.5, 231.6, 254.8, 279.6, 304.2, 347.4, 370.7, 395.4, 420.0],
          fallbackX: 108.2, fallbackMaxWidth: 226
        },
        address: { x: 112.0, y: 171.6, size: 11, maxWidth: 344 },
        accidentDate: {
          y: 426.6, size: 12,
          parts: { year: [88.2, 116.6, 144.2, 172.6], month: [215.2, 243.6], day: [286.6, 315.2] }
        },
        accidentPlace: { x: 413.0, y: 426.6, size: 11, maxWidth: 160 },
        hospital: { x: 413.0, y: 460.8, size: 11, maxWidth: 88 },
        diagnosis: { x: 413.0, y: 484.0, size: 11.5, maxWidth: 170, align: 'center', cx: 496.5 },
        detail: { x: 75.0, y: 456.0, size: 11.5, maxWidth: 272, lineHeight: 12.0, lines: 2 },
        bank: { x: 120.0, y: 673.0, size: 11, maxWidth: 72 },
        account: { x: 246.0, y: 673.0, size: 11, maxWidth: 210 },
        holder: { x: 509.0, y: 673.0, size: 11, maxWidth: 64 },
        writeDate: {
          y: 777.2, size: 12,
          parts: { year: [89.6, 117.8, 145.4, 173.8], month: [216.4, 244.8], day: [287.9, 316.4] }
        },
        signName: { x: 446.0, y: 777.2, size: 15, maxWidth: 58, cover: { x: 436.0, y: 762.0, w: 68.0, h: 18.0 } },
        signature: { x: 512.0, y: 754.0, w: 56.0, h: 25.0, clear: true },
        writeDate1: { page: 3, y: 588.0, size: 12, parts: { year: 62.0, month: [100.0, 112.0], day: [146.0, 158.0] } },
        signName1: { page: 3, x: 238.0, y: 588.0, size: 19, maxWidth: 62 },
        signature1: { page: 3, x: 309.0, y: 558.0, w: 58.0, h: 38.0 },
        contractorSign1: { page: 3, x: 524.0, y: 550.0, w: 44.0, h: 24.0, when: 'separate' }
      },
      checks: {
        recipient: { '보험계약자': [97.5, 223.3], '피보험자': [209.1, 223.3], '기타': [320.4, 223.3] },
        accidentType: { '상해': [95.9, 394.4], '질병': [175.2, 394.4], '교통사고': [250.3, 394.4] },
        claimKind: { '추가': [359.0, 394.4] },
        accountType: { '자동이체': [93.5, 635.9, 10] }
      },
      consent: [
        { page: 1, size: 12, boxes: [[532.7, 333.4], [532.2, 410.0], [532.0, 496.6]] },
        { page: 2, size: 12, boxes: [[528.7, 139.0], [528.7, 217.5], [528.7, 305.3], [528.7, 640.8], [528.7, 716.5]] },
        { page: 3, size: 12, boxes: [[528.6, 252.0], [528.6, 279.1], [528.0, 390.6]] }
      ]
    },
    db: {
      id: 'db', label: 'DB손해', insurer: 'DB손해보험',
      file: 'templates/db_standard.pdf', allOffset: 4, first: 0, last: 4,
      checkCenter: true, checkSize: 9.5, signerOnSeparate: 'insured',
      fields: {
        name: { x: 148.5, y: 147.0, size: 14, maxWidth: 98 },
        rrn: { x: 300.0, y: 147.0, size: 14, maxWidth: 115 },
        address: { x: 148.5, y: 193.5, size: 12, maxWidth: 412 },
        phone: { x: 148.5, y: 239.0, size: 14, maxWidth: 98 },
        email: { x: 300.0, y: 239.0, size: 13, maxWidth: 118 },
        recipientName: { x: 270.0, y: 216.0, size: 12, maxWidth: 82 },
        accidentDate: { y: 372.8, size: 12, align: 'center', parts: { year: 128.7, month: 168.0, day: 199.5, hour: 230.9, minute: 262.2 } },
        accidentPlace: { x: 103.0, y: 399.0, size: 12, maxWidth: 190 },
        hospital: { x: 373.0, y: 399.0, size: 12, maxWidth: 190 },
        detail: { x: 103.0, y: 418.0, size: 10.5, maxWidth: 460, lineHeight: 11.5, lines: 2 },
        bank: { x: 373.0, y: 553.6, size: 12, maxWidth: 62 },
        account: { x: 176.0, y: 553.6, size: 13, maxWidth: 158 },
        holder: { x: 475.4, y: 553.6, size: 12, maxWidth: 78 },
        writeDate: { y: 692.4, size: 13, align: 'center', parts: { year: 83.0, month: 139.4, day: 190.6 } },
        signName: { x: 416.0, y: 692.4, size: 12, maxWidth: 50 },
        signature: { x: 470.0, y: 682.0, w: 70.0, h: 20.0 },
        beneficiaryName: { x: 416.0, y: 726.4, size: 12, maxWidth: 50 },
        beneficiarySign: { x: 470.0, y: 716.0, w: 70.0, h: 20.0 },
        contractorSignName: { x: 416.0, y: 709.4, size: 12, when: 'separate' },
        contractorSign: { x: 470.0, y: 699.0, w: 70.0, h: 20.0, when: 'separate' },
        writeDate5: { page: 4, y: 678.2, size: 12, yearDigits: 2, align: 'center', parts: { year: 102.0, month: 150.2, day: 201.3 } },
        signName5: { page: 4, x: 416.0, y: 676.8, size: 12, maxWidth: 50 },
        signature5: { page: 4, x: 470.0, y: 668.0, w: 70.0, h: 16.0 },
        beneficiaryName5: { page: 4, x: 416.0, y: 712.8, size: 12, maxWidth: 50 },
        beneficiarySign5: { page: 4, x: 470.0, y: 704.0, w: 70.0, h: 16.0 },
        contractorSignName5: { page: 4, x: 416.0, y: 694.8, size: 12, when: 'separate' },
        contractorSign5: { page: 4, x: 470.0, y: 686.0, w: 70.0, h: 16.0, when: 'separate' }
      },
      checks: {
        recipient: { '보험계약자': [115.1, 212.1], '피보험자': [171.2, 212.1], '기타': [219.3, 212.1] },
        accidentType: { '상해': [128.5, 344.1], '질병': [169.0, 344.1], '교통사고': [209.5, 344.1], '기타': [250.1, 344.1] },
        claimKind: { '최초': [404.3, 344.1], '추가': [461.2, 344.1] },
        accountType: { '자동이체': [140.0, 525.8] }
      },
      consent: [
        { page: 1, size: 11, boxes: [[546.7, 399.0], [546.7, 489.1], [546.7, 581.9]] },
        { page: 2, size: 11, boxes: [[546.7, 501.6], [546.7, 604.0], [546.7, 741.7]] },
        { page: 3, size: 11, boxes: [[546.6, 497.5], [546.6, 597.4]] },
        { page: 4, size: 11, boxes: [[546.6, 176.8], [546.6, 247.7], [546.6, 382.6]] }
      ]
    }
  };
  var ORDER = ['kb', 'db'];

  /* ---------------------------- 서명 이미지 ---------------------------- */
  var sigCanvas = null;
  function signatureDataUrl(name) {
    return new Promise(function (resolve) {
      var text = String(name || '').trim();
      if (!text) { resolve(null); return; }
      try {
        var cv = document.createElement('canvas');
        cv.width = 520; cv.height = 190;
        var ctx = cv.getContext('2d');
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.fillStyle = '#12233a';
        var fam = '"Nanum Brush Script","Segoe Script","Apple SD Gothic Neo",cursive';
        ctx.font = '600 92px ' + fam;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cv.width / 2, cv.height / 2 + 6);
        // 여백 잘라내기 (투명 배경 유지)
        var img = ctx.getImageData(0, 0, cv.width, cv.height);
        var d = img.data, minX = cv.width, minY = cv.height, maxX = 0, maxY = 0, found = false;
        for (var y = 0; y < cv.height; y++) {
          for (var x = 0; x < cv.width; x++) {
            var i = (y * cv.width + x) * 4;
            if (d[i + 3] > 12 && (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235)) {
              found = true;
              if (x < minX) minX = x; if (x > maxX) maxX = x;
              if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
          }
        }
        if (!found) { resolve(cv.toDataURL('image/png')); return; }
        var pad = 8;
        minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
        maxX = Math.min(cv.width, maxX + pad); maxY = Math.min(cv.height, maxY + pad);
        var cw = maxX - minX, ch = maxY - minY;
        var out = document.createElement('canvas');
        out.width = cw; out.height = ch;
        out.getContext('2d').drawImage(cv, minX, minY, cw, ch, 0, 0, cw, ch);
        resolve(out.toDataURL('image/png'));
      } catch (e) { resolve(null); }
    });
  }

  /* ---------------------------- 입력 상태 ---------------------------- */
  var state = {
    chips: { recipient: 'none', accidentType: 'none', claimKind: 'none', consentOpt: 'none' },
    consent: true,          // 필수동의 체크 표시
    signMode: 'typed',      // 'typed' | 'handwriting'
    autoAccount: false,
    selected: {},           // { kb: true }
    mode: 'separate'
  };
  var IDS = ['ins_name', 'ins_rrn', 'ins_phone', 'ins_addr', 'con_name', 'con_rrn', 'con_phone', 'con_addr',
    'ben_name', 'ben_rrn', 'ben_phone', 'ben_addr', 'rec_name', 'rec_phone', 'gua_name', 'gua_rel',
    'gua_father', 'gua_mother', 'bank', 'account', 'holder_rel', 'detail'];

  function field(id) { return $('#f_' + id); }
  function val(id) { var el = field(id); return el ? String(el.value || '').trim() : ''; }
  function setVal(id, v) { var el = field(id); if (el) elit(el, v); }
  function elit(el, v) { el.value = v == null ? '' : v; }

  /* ---------------------------- 화면 그리기 ---------------------------- */
  function setChips(group, value) {
    state.chips[group] = value;
    $$('.chips[data-group="' + group + '"] .chip').forEach(function (b) {
      b.classList.toggle('on', b.dataset.value === value);
    });
  }
  function setPill(id, on) { var b = $('#' + id); if (b) b.classList.toggle('on', !!on); }
  function refreshSignaturePreview() {
    var box = $('#signPreview');
    if (!box) return;
    var nm = val('ins_name');
    if (state.signMode === 'handwriting') {
      box.textContent = nm || '안창호체 서명';
      box.style.opacity = '1';
    } else {
      box.textContent = '안창호체 서명';
      box.style.opacity = '.55';
    }
  }
  function refreshInsCount() {
    var n = ORDER.filter(function (k) { return state.selected[k]; }).length;
    $('#insCount').textContent = n + '곳 선택';
    ORDER.forEach(function (k) {
      var cb = $('#ins-' + k);
      if (cb) cb.checked = !!state.selected[k];
    });
    refreshGenerate();
  }
  function canGenerate() {
    var n = ORDER.filter(function (k) { return state.selected[k]; }).length;
    if (!n) return false;
    if (!val('ins_name')) return false;
    if (digitsOnly(val('ins_rrn')).length !== 13) return false;
    if (!$('#f_writedate').value) return false;
    return true;
  }
  function refreshGenerate() {
    var btn = $('#btnGenerate');
    var ok = canGenerate();
    btn.classList.toggle('ready', ok);
    btn.disabled = !ok;
  }

  /* ---------------------------- 폼 → 값 ---------------------------- */
  function sameContractor() { return $('#btnSameContractor').classList.contains('on'); }
  function collect() {
    var insured = { name: val('ins_name'), rrn: val('ins_rrn'), phone: val('ins_phone'), addr: val('ins_addr') };
    var contractorSame = sameContractor();
    var contractor = contractorSame
      ? { name: insured.name, rrn: insured.rrn, phone: insured.phone, addr: insured.addr, same: true }
      : { name: val('con_name'), rrn: val('con_rrn'), phone: val('con_phone'), addr: val('con_addr'), same: false };
    var beneficiary = {
      name: val('ben_name') || (contractorSame ? insured.name : contractor.name) || insured.name,
      rrn: val('ben_rrn'), phone: val('ben_phone'), addr: val('ben_addr')
    };
    var recChoice = state.chips.recipient;
    var recName = val('rec_name') || (recChoice === 'contractor' ? contractor.name : (recChoice === 'insured' ? insured.name : ''));
    var recPhone = val('rec_phone') || (recChoice === 'contractor' ? contractor.phone : (recChoice === 'insured' ? insured.phone : ''));
    var holderRel = val('holder_rel');
    var holder = holderRel === '본인' ? insured.name : '';   // 관계가 '본인'일 때만 예금주 이름을 넣는다
    return {
      insured: insured, contractor: contractor, beneficiary: beneficiary,
      recipientChoice: recChoice, recipientName: '',   // DB 1p '기타(성명)' 칸은 쓰지 않는다(선택지: 보험계약자·피보험자·표시 안 함)
      recipientPhone: recChoice === 'none' ? '' : prettyPhoneDigits(recPhone),
      guardian: { name: val('gua_name'), relation: val('gua_rel'), father: val('gua_father'), mother: val('gua_mother') },
      bank: val('bank'), account: val('account'), holderRel: holderRel, holder: holder,
      autoAccount: state.autoAccount,
      accidentType: state.chips.accidentType, claimKind: state.chips.claimKind,
      detail: val('detail'),
      consentRequired: state.consent,
      consentOptional: state.chips.consentOpt,
      signMode: state.signMode,
      writeDate: $('#f_writedate').value || todayISO()
    };
  }
  function prettyPhoneDigits(v) { return formatPhoneKR(v); }

  /* ---------------------------- PDF 채우기 ---------------------------- */
  var FONT_BYTES = null;
  var fileCache = {};
  function fetchBytes(url) {
    if (fileCache[url]) return Promise.resolve(fileCache[url]);
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('파일을 불러오지 못했습니다: ' + url);
      return r.arrayBuffer();
    }).then(function (b) {
      var u8 = new Uint8Array(b);
      fileCache[url] = u8;
      return u8;
    });
  }
  function getFontBytes() {
    if (FONT_BYTES) return Promise.resolve(FONT_BYTES);
    return fetchBytes('assets/NanumGothic.ttf').then(function (b) { FONT_BYTES = b; return b; });
  }

  function dateParts(iso) {
    var v = (iso || todayISO()).split('-');
    return { y: v[0] || '', m: v[1] || '', d: v[2] || '' };
  }

  function drawWrapped(page, font, text, f, ink) {
    var size = f.size || 10;
    var lines = wrapText(font, text, size, f.maxWidth || 400);
    lines.slice(0, f.lines || 2).forEach(function (ln, i) {
      page.drawText(ln, { x: f.x, y: page.getHeight() - (f.y + i * (f.lineHeight || 11)), size: size, font: font, color: ink });
    });
  }

  function drawDigits(page, font, f, src, ink) {
    if (!src) return;
    var centers = f.centers || [];
    src.split('').slice(0, centers.length).forEach(function (ch, i) {
      var w = font.widthOfTextAtSize(ch, f.size);
      page.drawText(ch, { x: centers[i] - w / 2, y: page.getHeight() - f.y, size: f.size, font: font, color: ink });
    });
  }

  function fillDoc(doc, tpl, data, offset, font, ink, mark, sigImages) {
    var PDFLib = window.PDFLib;
    var rgb = PDFLib.rgb;
    var pageAt = function (f) { return doc.getPage((f && f.page != null ? f.page : 0) + offset); };
    var firstPage = doc.getPage(offset);
    var separate = !data.contractor.same;
    var claimantName = data.beneficiary.name || data.insured.name;
    var signerName = tpl.signerOnSeparate === 'contractor' && separate ? data.contractor.name : claimantName;
    var wp = dateParts(data.writeDate);

    // 덮개(배경 안내문 위에 쓰는 칸)
    Object.keys(tpl.fields).forEach(function (k) {
      var f = tpl.fields[k];
      if (!f.cover) return;
      if (f.when === 'separate' && !separate) return;
      var page = pageAt(f);
      page.drawRectangle({
        x: f.cover.x, y: page.getHeight() - f.cover.y - f.cover.h,
        width: f.cover.w, height: f.cover.h, color: rgb(1, 1, 1)
      });
    });

    var skip = function (f) { return f.when === 'separate' && !separate; };

    Object.keys(tpl.fields).forEach(function (key) {
      var f = tpl.fields[key];
      if (f.w || /^signature/.test(key) || /Sign$/.test(key) || /^beneficiarySign/.test(key)) return; // 서명 이미지는 따로
      if (skip(f)) return;
      var page = pageAt(f);
      var baseY = page.getHeight() - f.y;
      var put;

      if (f.type === 'digits') {
        var src = f.from === 'contractorRrn' ? digitsOnly(data.contractor.rrn)
          : f.from === 'phone' ? digitsOnly(data.insured.phone)
            : f.from === 'recipientPhone' ? digitsOnly(data.recipientPhone)
              : digitsOnly(data.insured.rrn);
        if (!src) return;
        if (f.from === 'phone' && src.length !== (f.centers || []).length) {
          var fb = formatPhoneKR(data.insured.phone);
          if (!fb) return;
          var sz = fitSize(font, fb, f.size, f.fallbackMaxWidth);
          page.drawText(fb, { x: f.fallbackX || f.x || 0, y: baseY, size: sz, font: font, color: ink });
          return;
        }
        drawDigits(page, font, f, src, ink);
        return;
      }
      if (key === 'accidentDate') {
        return; // 이 샘플에는 사고일 입력칸이 없어 비워 둡니다
      }
      if (key.indexOf('writeDate') === 0) {
        var p = f.parts || {};
        put = function (s, tgt) {
          if (!s || tgt == null) return;
          if (Array.isArray(tgt)) {
            var v = String(s).padStart(tgt.length, '0');
            v.split('').slice(0, tgt.length).forEach(function (ch, i) {
              var w = font.widthOfTextAtSize(ch, f.size);
              page.drawText(ch, { x: tgt[i] - w / 2, y: baseY, size: f.size, font: font, color: ink });
            });
          } else {
            var w2 = font.widthOfTextAtSize(s, f.size);
            page.drawText(s, { x: tgt - w2 / 2, y: baseY, size: f.size, font: font, color: ink });
          }
        };
        put(f.yearDigits === 2 ? wp.y.slice(2) : wp.y, p.year);
        put(String(Number(wp.m)), p.month);
        put(String(Number(wp.d)), p.day);
        return;
      }
      if (key === 'detail') {
        drawWrapped(page, font, data.detail, f, ink);
        return;
      }

      // 값 정하기
      var v = null;
      if (key === 'name') v = data.insured.name;
      else if (key === 'rrn') v = prettyRrn(data.insured.rrn);
      else if (key === 'phone') v = data.recipientPhone || '';
      else if (key === 'recipientPhone') v = data.recipientPhone || '';
      else if (key === 'address') v = data.insured.addr;
      else if (key === 'contractorName') v = separate ? data.contractor.name : data.insured.name;
      else if (key === 'recipientName') v = data.recipientName || '';
      else if (key === 'bank') v = data.autoAccount ? '' : data.bank;
      else if (key === 'account') v = data.autoAccount ? '' : data.account;
      else if (key === 'holder') v = data.autoAccount ? '' : data.holder;
      // DB 청구서 1p·5p의 '피보험자(성명)' 칸은 피보험자, KB의 '보험금 청구자' 칸은 청구인
      else if (/^signName/.test(key)) v = tpl.id === 'db' ? data.insured.name : signerName;
      else if (key === 'beneficiaryName' || key === 'beneficiaryName5') v = claimantName;
      else if (key === 'contractorSignName' || key === 'contractorSignName5') v = data.contractor.name;
      if (!v) return;
      var size = fitSize(font, v, f.size || 10, f.maxWidth);
      var tx = f.x == null ? 0 : f.x;
      if (f.align === 'center' && f.cx != null) tx = f.cx - font.widthOfTextAtSize(v, size) / 2;
      page.drawText(v, { x: tx, y: baseY, size: size, font: font, color: ink });
    });

    /* 체크 표시 */
    function drawCheck(pos, fallbackSize) {
      if (!pos) return;
      var obj = !Array.isArray(pos);
      var page = obj && pos.page != null ? doc.getPage(pos.page + offset) : firstPage;
      var cx = obj ? pos.x : pos[0];
      var cy = obj ? pos.y : pos[1];
      var sz = obj && pos.size ? pos.size : (Array.isArray(pos) && pos[2] ? pos[2] : (fallbackSize || tpl.checkSize || 11));
      if (tpl.checkCenter) {
        var w = font.widthOfTextAtSize('V', sz);
        page.drawText('V', { x: cx - w / 2, y: page.getHeight() - cy - sz * 0.35, size: sz, font: font, color: mark });
      } else {
        page.drawText('V', { x: cx, y: page.getHeight() - cy, size: sz, font: font, color: mark });
      }
    }
    var CH = tpl.checks || {};
    if (data.recipientChoice === 'contractor') drawCheck((CH.recipient || {})['보험계약자']);
    if (data.recipientChoice === 'insured') drawCheck((CH.recipient || {})['피보험자']);
    if (data.accidentType === 'disease') drawCheck((CH.accidentType || {})['질병']);
    if (data.accidentType === 'injury') drawCheck((CH.accidentType || {})['상해']);
    if (data.claimKind === 'new') drawCheck((CH.claimKind || {})['최초']);
    if (data.claimKind === 'extra') drawCheck((CH.claimKind || {})['추가']);
    if (data.autoAccount) drawCheck((CH.accountType || {})['자동이체']);

    /* 동의함 체크 */
    var drawConsent = data.consentRequired || data.consentOptional === 'agree';
    if (drawConsent) {
      (tpl.consent || []).forEach(function (block) {
        var page = doc.getPage(block.page + offset);
        var sz = block.size || 11;
        block.boxes.forEach(function (box) {
          var w = font.widthOfTextAtSize('V', sz);
          page.drawText('V', { x: box[0] - w / 2, y: page.getHeight() - box[1] - sz * 0.35, size: sz, font: font, color: mark });
        });
      });
    }

    /* 서명 이미지 */
    function drawSig(f, img) {
      if (!f || !img) return;
      var page = doc.getPage((f.page == null ? 0 : f.page) + offset);
      if (f.clear) {
        page.drawRectangle({
          x: f.x + 2.2, y: page.getHeight() - f.y - f.h + 2.2,
          width: Math.max(1, f.w - 4.4), height: Math.max(1, f.h - 4.4), color: rgb(1, 1, 1)
        });
      }
      var scale = Math.min(f.w / img.width, f.h / img.height);
      var w = img.width * scale, h = img.height * scale;
      page.drawImage(img, {
        x: f.x + (f.w - w) / 2,
        y: page.getHeight() - f.y - f.h + (f.h - h) / 2,
        width: w, height: h
      });
    }
    if (data.signMode === 'handwriting' && sigImages) {
      var F = tpl.fields;
      if (tpl.id === 'kb') {
        drawSig(F.signature, sigImages.claimant);
        drawSig(F.signature1, sigImages.claimant);
        if (separate) drawSig(F.contractorSign1, sigImages.contractor);
      } else {
        drawSig(F.signature, sigImages.insured);
        drawSig(F.beneficiarySign, sigImages.claimant);
        drawSig(F.signature5, sigImages.insured);
        drawSig(F.beneficiarySign5, sigImages.claimant);
        if (separate) { drawSig(F.contractorSign, sigImages.contractor); drawSig(F.contractorSign5, sigImages.contractor); }
      }
    }
  }

  /* ---------------------------- PDF 만들기 ---------------------------- */
  async function makeDocs(data, ids) {
    var PDFLib = window.PDFLib;
    var PDFDocument = PDFLib.PDFDocument;
    var fontBytes = await getFontBytes();
    var ink = PDFLib.rgb(0.05, 0.09, 0.22);
    var mark = PDFLib.rgb(0.75, 0.12, 0.05);

    // 서명 이미지(필요한 사람만)
    var sigImages = null;
    if (data.signMode === 'handwriting') {
      await ensureBrushFont();
      var claimName = data.beneficiary.name || data.insured.name;
      var sigs = {
        insured: await signatureDataUrl(data.insured.name),
        contractor: !data.contractor.same ? await signatureDataUrl(data.contractor.name) : null,
        claimant: await signatureDataUrl(claimName)
      };
      sigImages = { insured: null, contractor: null, claimant: null, raw: sigs };
    }

    async function embedSigs(doc) {
      if (!sigImages) return null;
      var out = {};
      for (var k of ['insured', 'contractor', 'claimant']) {
        var durl = sigImages.raw[k];
        out[k] = durl ? await doc.embedPng(durl) : null;
      }
      return out;
    }

    var results = [];
    if (data.mode === 'combined') {
      var allBytes = await fetchBytes('templates/all-forms.pdf');
      var doc = await PDFDocument.load(allBytes);
      doc.registerFontkit(window.fontkit);
      var font = await doc.embedFont(fontBytes, { subset: false });
      var imgs = await embedSigs(doc);
      ids.forEach(function (id) {
        fillDoc(doc, TPL[id], data, TPL[id].allOffset, font, ink, mark, imgs);
      });
      // 고르지 않은 보험사의 페이지는 합본에서 뺀다 (예: DB만 고르면 5p)
      var keep = [];
      ids.forEach(function (id) {
        var t = TPL[id];
        for (var p = t.first; p <= t.last; p++) keep.push(p + t.allOffset);
      });
      for (var i = doc.getPageCount() - 1; i >= 0; i--) {
        if (keep.indexOf(i) < 0) doc.removePage(i);
      }
      var bytes = await doc.save();
      results.push({
        name: '보험금청구서_합본_' + safeFile(data.insured.name) + '_' + data.writeDate.replace(/-/g, '') + '.pdf',
        bytes: bytes,
        pages: doc.getPageCount()
      });
    } else {
      for (var i = 0; i < ids.length; i++) {
        var tpl = TPL[ids[i]];
        var b = await fetchBytes(tpl.file);
        var d = await PDFDocument.load(b);
        d.registerFontkit(window.fontkit);
        var f = await d.embedFont(fontBytes, { subset: false });
        var im = await embedSigs(d);
        fillDoc(d, tpl, data, 0, f, ink, mark, im);
        for (var p = d.getPageCount() - 1; p >= 0; p--) {
          if (p < tpl.first || p > tpl.last) d.removePage(p);
        }
        var outBytes = await d.save();
        results.push({
          name: '보험금청구서_' + tpl.insurer + '_' + safeFile(data.insured.name) + '_' + data.writeDate.replace(/-/g, '') + '.pdf',
          bytes: outBytes,
          pages: d.getPageCount(),
          insurer: tpl.insurer
        });
      }
    }
    return results;
  }

  function downloadBlob(name, bytes) {
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  function ensureBrushFont() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return document.fonts.load('600 92px "Nanum Brush Script"').catch(function () {});
  }

  async function generate() {
    var status = $('#genStatus');
    status.className = 'genstatus';
    if (!canGenerate()) {
      status.className = 'genstatus err';
      status.textContent = '피보험자 이름·주민번호(13자리)·작성일과 보험사를 확인하세요.';
      return;
    }
    var ids = ORDER.filter(function (k) { return state.selected[k]; });
    var data = collect();
    data.mode = state.mode;
    var btn = $('#btnGenerate');
    var old = btn.textContent;
    btn.disabled = true;
    btn.textContent = '청구서 만드는 중…';
    status.textContent = '입력값을 양식에 옮겨 PDF를 만들고 있습니다.';
    try {
      var t0 = Date.now();
      var files = await makeDocs(data, ids);
      files.forEach(function (f, i) {
        setTimeout(function () { downloadBlob(f.name, f.bytes); }, i * 700);
      });
      var secs = ((Date.now() - t0) / 1000).toFixed(1);
      status.className = 'genstatus ok';
      status.textContent = files.map(function (f) { return f.name + ' (' + f.pages + 'p)'; }).join(' · ') +
        ' — ' + secs + '초, 브라우저 안에서만 생성했습니다.';
    } catch (e) {
      console.error(e);
      status.className = 'genstatus err';
      status.textContent = 'PDF를 만들지 못했습니다: ' + (e && e.message ? e.message : e);
    } finally {
      btn.textContent = old;
      refreshGenerate();
    }
  }

  /* ---------------------------- 고객 정보 저장/불러오기 ---------------------------- */
  function readForm() {
    var out = { fields: {}, chips: state.chips, consent: state.consent, signMode: state.signMode, autoAccount: state.autoAccount, sameContractor: sameContractor(), writeDate: $('#f_writedate').value };
    IDS.forEach(function (id) { out.fields[id] = val(id); });
    return out;
  }
  function applyForm(o) {
    if (!o) return;
    IDS.forEach(function (id) {
      if (o.fields && Object.prototype.hasOwnProperty.call(o.fields, id)) setVal(id, o.fields[id]);
    });
    if (o.chips) {
      ['recipient', 'accidentType', 'claimKind', 'consentOpt'].forEach(function (g) {
        if (o.chips[g]) setChips(g, o.chips[g]);
      });
    }
    if (typeof o.consent === 'boolean') { state.consent = o.consent; setPill('btnConsent', state.consent); }
    if (o.signMode === 'typed' || o.signMode === 'handwriting') {
      state.signMode = o.signMode; syncSignMode();
    }
    if (typeof o.autoAccount === 'boolean') { state.autoAccount = o.autoAccount; setPill('btnAutoAccount', state.autoAccount); }
    if (typeof o.sameContractor === 'boolean') setPill('btnSameContractor', o.sameContractor);
    if (o.writeDate) $('#f_writedate').value = o.writeDate;
    refreshSignaturePreview();
    refreshGenerate();
  }
  function saveCustomer() {
    var payload = {
      app: 'quick-claim-sample', version: 1, savedAt: new Date().toISOString(),
      note: '주민번호가 들어 있는 파일입니다. 보관 장소에 주의하세요.',
      form: readForm()
    };
    var name = '고객정보_' + safeFile(val('ins_name') || '무명') + '_' + todayISO().replace(/-/g, '') + '.json';
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
    hint('고객 정보를 ' + name + ' 파일로 저장했습니다. 주민번호가 들어 있으니 보관에 주의하세요.');
  }
  function hint(msg) {
    var status = $('#genStatus');
    status.className = 'genstatus';
    status.textContent = msg;
  }
  function loadCustomerFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var o = JSON.parse(String(reader.result));
        applyForm(o.form || o);
        hint('저장한 고객 정보를 불러왔습니다.');
      } catch (e) {
        var status = $('#genStatus');
        status.className = 'genstatus err';
        status.textContent = 'JSON 파일을 읽지 못했습니다.';
      }
    };
    reader.readAsText(file);
  }

  /* ---------------------------- 이벤트 연결 ---------------------------- */
  function syncSignMode() {
    var b = $('#btnSignMode');
    if (state.signMode === 'handwriting') { b.classList.add('on'); b.textContent = '안창호체 서명'; }
    else { b.classList.remove('on'); b.textContent = '서명란에 이름 넣기'; }
    refreshSignaturePreview();
  }

  function bind() {
    // chips
    $$('.chips').forEach(function (box) {
      var group = box.dataset.group;
      if (!group) return;
      box.addEventListener('click', function (ev) {
        var chip = ev.target.closest('.chip');
        if (!chip || !box.contains(chip)) return;
        setChips(group, chip.dataset.value);
      });
    });
    setChips('recipient', 'none');
    setChips('accidentType', 'none');
    setChips('claimKind', 'none');
    setChips('consentOpt', 'none');

    // 동일 버튼
    $('#btnSameContractor').addEventListener('click', function () {
      var on = !this.classList.contains('on');
      setPill('btnSameContractor', on);
      if (on) {
        setVal('con_name', val('ins_name')); setVal('con_rrn', val('ins_rrn'));
        setVal('con_phone', val('ins_phone')); setVal('con_addr', val('ins_addr'));
      }
    });
    $('#btnSameBenefIns').addEventListener('click', function () {
      copyParty('ins', 'ben');
    });
    $('#btnSameBenefCon').addEventListener('click', function () {
      if (!sameContractor()) copyParty('con', 'ben');
      else copyParty('ins', 'ben');
    });
    $('#btnRecIns').addEventListener('click', function () {
      setVal('rec_name', val('ins_name')); setVal('rec_phone', val('ins_phone'));
      setChips('recipient', 'insured');
    });
    $('#btnRecCon').addEventListener('click', function () {
      var src = sameContractor() ? 'ins' : 'con';
      setVal('rec_name', val(src + '_name')); setVal('rec_phone', val(src + '_phone'));
      setChips('recipient', 'contractor');
    });
    function copyParty(from, to) {
      setVal(to + '_name', val(from + '_name'));
      setVal(to + '_rrn', val(from + '_rrn'));
      setVal(to + '_phone', val(from + '_phone'));
      setVal(to + '_addr', val(from + '_addr'));
    }

    // 자동이체
    $('#btnAutoAccount').addEventListener('click', function () {
      state.autoAccount = !state.autoAccount;
      setPill('btnAutoAccount', state.autoAccount);
      this.textContent = state.autoAccount ? '자동이체 계좌로 요청 (누르면 해제)' : '자동이체 계좌로 요청';
      ['f_bank', 'f_account'].forEach(function (id) {
        var el = $('#' + id);
        if (el) el.disabled = state.autoAccount;
      });
    });

    // 필수동의
    setPill('btnConsent', state.consent);
    $('#btnConsent').addEventListener('click', function () {
      state.consent = !state.consent;
      setPill('btnConsent', state.consent);
      this.textContent = state.consent ? '체크 표시' : '표시 안 함';
    });
    $('#btnSignMode').addEventListener('click', function () {
      state.signMode = state.signMode === 'typed' ? 'handwriting' : 'typed';
      syncSignMode();
    });
    syncSignMode();

    // 작성일 기본값
    $('#f_writedate').value = todayISO();

    // 보험사 선택
    $$('.ins input').forEach(function (cb) {
      cb.addEventListener('change', function () {
        state.selected[cb.dataset.id] = cb.checked;
        refreshInsCount();
      });
    });
    $('#btnAll').addEventListener('click', function () {
      ORDER.forEach(function (k) { state.selected[k] = true; }); refreshInsCount();
    });
    $('#btnNone').addEventListener('click', function () {
      state.selected = {}; refreshInsCount();
    });
    $('#btnAllDamage').addEventListener('click', function () {
      var all = ORDER.every(function (k) { return state.selected[k]; });
      ORDER.forEach(function (k) { state.selected[k] = !all; }); refreshInsCount();
    });
    $('#rng-kb').textContent = '1-4p';
    $('#rng-db').textContent = '5-9p';
    refreshInsCount();

    // 생성 모드
    $$('.segbtn').forEach(function (b) {
      b.addEventListener('click', function () {
        state.mode = b.dataset.mode;
        $$('.segbtn').forEach(function (x) { x.classList.toggle('active', x === b); });
      });
    });

    // 생성
    $('#btnGenerate').addEventListener('click', generate);

    // 저장/불러오기
    $('#btnSaveCustomer').addEventListener('click', saveCustomer);
    $('#btnLoadCustomer').addEventListener('click', function () { $('#customerFile').click(); });
    $('#customerFile').addEventListener('change', function () {
      loadCustomerFile(this.files && this.files[0]);
      this.value = '';
    });

    // 모두 지우기
    $('#btnClear').addEventListener('click', function () {
      IDS.forEach(function (id) { setVal(id, ''); });
      setPill('btnSameContractor', false);
      setChips('recipient', 'none'); setChips('accidentType', 'none');
      setChips('claimKind', 'none'); setChips('consentOpt', 'none');
      state.consent = true; setPill('btnConsent', true); $('#btnConsent').textContent = '체크 표시';
      state.autoAccount = false; setPill('btnAutoAccount', false);
      state.signMode = 'typed'; syncSignMode();
      $('#f_writedate').value = todayISO();
      hint('입력을 모두 지웠습니다.');
      refreshGenerate();
    });

    // 입력 변화 → 생성 버튼/서명 미리보기
    IDS.forEach(function (id) {
      var el = field(id);
      if (el) el.addEventListener('input', function () { refreshGenerate(); if (id === 'ins_name') refreshSignaturePreview(); });
    });
    $('#f_writedate').addEventListener('change', refreshGenerate);
  }

  document.addEventListener('DOMContentLoaded', function () {
    bind();
    refreshGenerate();
  });
})();
