/**
 * KitchenSpec - Kitchen specification calculator
 * Local, offline-first. Loads price from built-in JSON or user-provided file.
 */
(function () {
  'use strict';

  // -------------------- State --------------------
  const STORAGE_KEY = 'kitchenspec_state_v1';
  const PRICE_KEY = 'kitchenspec_price_v1';

  // Публичная ссылка на актуальный прайс-лист (Яндекс.Диск).
  const PUBLIC_PRICE_URL = 'https://disk.yandex.ru/i/j6O5Ozos66vkMg';
  const YANDEX_DOWNLOAD_API = 'https://cloud-api.yandex.net/v1/disk/public/resources/download?public_key=';

  // Встроенная копия прайса с Яндекс.Диска (на случай отсутствия интернета).
  const DEFAULT_ITEMS = [
    {"section":"Нижние модули","sku":"NM-01","name":"Модуль нижний 60 см (база)","unit":"см","price":45,"type":"per_cm"},
    {"section":"Нижние модули","sku":"NM-02","name":"Модуль нижний с ящиками","unit":"см","price":52,"type":"per_cm"},
    {"section":"Нижние модули","sku":"NM-03","name":"Модуль под мойку","unit":"см","price":38,"type":"per_cm"},
    {"section":"Нижние модули","sku":"NM-04","name":"Модуль под варочную панель","unit":"см","price":41,"type":"per_cm"},
    {"section":"Нижние модули","sku":"NM-05","name":"Угловой нижний модуль 90×90","unit":"шт","price":18900,"type":"per_qty"},
    {"section":"Нижние модули","sku":"NM-06","name":"Торцевая панель / фальш-панель","unit":"шт","price":3200,"type":"per_qty"},
    {"section":"Верхние модули","sku":"VM-01","name":"Модуль верхний 60 см","unit":"см","price":28,"type":"per_cm"},
    {"section":"Верхние модули","sku":"VM-02","name":"Модуль верхний со стеклом","unit":"см","price":34,"type":"per_cm"},
    {"section":"Верхние модули","sku":"VM-03","name":"Угловой верхний модуль","unit":"шт","price":11200,"type":"per_qty"},
    {"section":"Верхние модули","sku":"VM-04","name":"Фасад глухой (запасной)","unit":"шт","price":2400,"type":"per_qty"},
    {"section":"Столешница и фартук","sku":"ST-01","name":"Столешница ЛДСП 38 мм","unit":"см","price":32,"type":"per_cm"},
    {"section":"Столешница и фартук","sku":"ST-02","name":"Столешница искусственный камень","unit":"см","price":95,"type":"per_cm"},
    {"section":"Столешница и фартук","sku":"ST-03","name":"Пристеночный бортик (плинтус)","unit":"см","price":9,"type":"per_cm"},
    {"section":"Столешница и фартук","sku":"ST-04","name":"Фартук ЛДСП 6 мм","unit":"см","price":18,"type":"per_cm"},
    {"section":"Столешница и фартук","sku":"ST-05","name":"Фартук стекло скинали","unit":"см","price":64,"type":"per_cm"},
    {"section":"Опции и работы","sku":"OP-01","name":"Ручка-скоба","unit":"шт","price":180,"type":"per_qty"},
    {"section":"Опции и работы","sku":"OP-02","name":"Петля с доводчиком","unit":"шт","price":260,"type":"per_qty"},
    {"section":"Опции и работы","sku":"OP-03","name":"Выдвижной ящик (комплект)","unit":"шт","price":1900,"type":"per_qty"},
    {"section":"Опции и работы","sku":"OP-04","name":"Сушилка для посуды","unit":"шт","price":1450,"type":"per_qty"},
    {"section":"Опции и работы","sku":"OP-05","name":"Подсветка LED 1 м","unit":"шт","price":2100,"type":"per_qty"},
    {"section":"Опции и работы","sku":"OP-06","name":"Монтаж кухни (% от материалов)","unit":"%","price":12,"type":"percent"}
  ];

  let items = [];
  let quantities = {}; // sku -> number
  let activeFilter = 'all';
  let searchQuery = '';
  let onlyFilled = false;
  let priceSourceLabel = 'Встроенный прайс по умолчанию';
  let priceUpdatedAt = '';
  let priceSourceUrl = '';

  // -------------------- DOM --------------------
  const $ = (id) => document.getElementById(id);
  const specBody = $('specBody');
  const emptyState = $('emptyState');
  const toastEl = $('toast');

  // -------------------- Utilities --------------------
  function fmtMoney(n) {
    const num = Number(n) || 0;
    return num.toLocaleString('ru-RU', { maximumFractionDigits: 0 }) + ' ₽';
  }
  function fmtPrice(item) {
    const num = Number(item.price) || 0;
    const base = num.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    if (item.type === 'percent') return base + ' %';
    return base + ' ₽/' + (item.unit || 'ед.');
  }
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeType(unit, type) {
    const u = String(unit || '').toLowerCase().trim();
    const t = String(type || '').toLowerCase().trim();
    if (t === 'percent' || u === '%' || u === 'процент') return 'percent';
    if (t === 'per_cm' || u === 'см' || u === 'cm' || u === 'мм' || u === 'm' || u === 'м') return 'per_cm';
    return 'per_qty';
  }
  function normalizeUnit(unit, type) {
    const t = normalizeType(unit, type);
    if (t === 'percent') return '%';
    if (t === 'per_cm') {
      const u = String(unit || '').toLowerCase().trim();
      if (u === 'мм') return 'мм';
      if (u === 'm' || u === 'м') return 'м';
      return 'см';
    }
    const u = String(unit || '').trim();
    return u || 'шт';
  }
  function toNumber(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v).trim();
    if (!s) return 0;
    // normalize spaces and decimal comma
    s = s.replace(/\s+/g, '').replace(',', '.');
    // keep only number chars
    s = s.replace(/[^0-9.\-]/g, '');
    // handle multiple dots
    const parts = s.split('.');
    if (parts.length > 2) s = parts[0] + '.' + parts.slice(1).join('');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function showToast(message, type) {
    toastEl.textContent = message;
    toastEl.className = 'toast show ' + (type || '');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toastEl.classList.remove('show'); }, 2800);
  }

  // -------------------- Persistence --------------------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          quantities = parsed.quantities && typeof parsed.quantities === 'object' ? parsed.quantities : {};
          activeFilter = parsed.activeFilter || 'all';
          searchQuery = parsed.searchQuery || '';
          onlyFilled = !!parsed.onlyFilled;
          if (parsed.params) {
            if (parsed.params.length != null) $('paramLength').value = parsed.params.length;
            if (parsed.params.topLength != null) $('paramTopLength').value = parsed.params.topLength;
            if (parsed.params.apronHeight != null) $('paramApronHeight').value = parsed.params.apronHeight;
            if (parsed.params.topHeight != null) $('paramTopHeight').value = parsed.params.topHeight;
            $('optSink').checked = !!parsed.params.optSink;
            $('optCooktop').checked = !!parsed.params.optCooktop;
            $('optCornerBottom').checked = !!parsed.params.optCornerBottom;
            $('optCornerTop').checked = !!parsed.params.optCornerTop;
          }
        }
      }
    } catch (e) { /* ignore */ }
  }

  function saveState() {
    try {
      const payload = {
        quantities: quantities,
        activeFilter: activeFilter,
        searchQuery: searchQuery,
        onlyFilled: onlyFilled,
        params: {
          length: $('paramLength').value,
          topLength: $('paramTopLength').value,
          apronHeight: $('paramApronHeight').value,
          topHeight: $('paramTopHeight').value,
          optSink: $('optSink').checked,
          optCooktop: $('optCooktop').checked,
          optCornerBottom: $('optCornerBottom').checked,
          optCornerTop: $('optCornerTop').checked
        }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) { /* ignore */ }
  }

  function loadSavedPrice() {
    try {
      const raw = localStorage.getItem(PRICE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return { items: parsed, label: 'Сохранённый прайс', updatedAt: '', source: '' };
      }
      if (parsed && Array.isArray(parsed.items)) {
        return {
          items: parsed.items,
          label: parsed.label || 'Сохранённый прайс',
          updatedAt: parsed.updatedAt || '',
          source: parsed.source || ''
        };
      }
      return null;
    } catch (e) { return null; }
  }

  function savePrice(itemsToSave, label, meta) {
    const info = meta || {};
    try {
      localStorage.setItem(PRICE_KEY, JSON.stringify({
        label: label || 'Загруженный прайс',
        items: itemsToSave,
        updatedAt: info.updatedAt || new Date().toISOString(),
        source: info.source || ''
      }));
    } catch (e) { /* ignore */ }
  }

  // -------------------- Data normalization --------------------
  function normalizeItems(rawItems) {
    const list = Array.isArray(rawItems) ? rawItems : [];
    const out = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const r = list[i] || {};
      const name = String(r.name || r['наименование'] || r['Наименование'] || r['название'] || '').trim();
      if (!name) continue;
      const lower = name.toLowerCase();
      if (lower === 'наименование' || lower === 'название') continue;

      let sku = String(r.sku || r['артикул'] || r['Артикул'] || r['код'] || r['Код'] || '').trim();
      if (!sku) sku = 'A-' + (i + 1);
      let finalSku = sku;
      let n = 2;
      while (seen.has(finalSku)) { finalSku = sku + '-' + n; n++; }
      seen.add(finalSku);

      const section = String(r.section || r['раздел'] || r['Раздел'] || r['категория'] || r['Категория'] || 'Прочее').trim() || 'Прочее';
      const unitRaw = r.unit || r['ед'] || r['Ед.'] || r['Ед'] || r['ед.'] || r['единица'] || '';
      const type = normalizeType(unitRaw, r.type);
      const unit = normalizeUnit(unitRaw, type);
      const price = toNumber(r.price != null ? r.price : (r['цена'] != null ? r['цена'] : (r['Цена'] != null ? r['Цена'] : (r['Цена, ₽'] != null ? r['Цена, ₽'] : (r['стоимость'] != null ? r['стоимость'] : 0)))));

      // skip obvious section-header rows with no real SKU pattern and no price
      const looksLikeHeader = !/^[A-Za-zА-Яа-я]{1,4}-?\d/.test(sku) && price === 0 && (lower.indexOf('модул') >= 0 || lower.indexOf('столешниц') >= 0 || lower.indexOf('опции') >= 0);
      if (looksLikeHeader) continue;

      out.push({
        sku: finalSku,
        section: section,
        name: name,
        unit: unit,
        price: price,
        type: type,
        defaultQty: toNumber(r.defaultQty || 0)
      });
    }
    return out;
  }
  // -------------------- Rendering --------------------
  function filledCount() {
    let n = 0;
    for (let i = 0; i < items.length; i++) {
      if (getQty(items[i].sku) > 0) n++;
    }
    return n;
  }

  function itemMatches(it) {
    if (activeFilter && activeFilter !== 'all' && it.section !== activeFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const name = String(it.name || '').toLowerCase();
      const sku = String(it.sku || '').toLowerCase();
      if (name.indexOf(q) < 0 && sku.indexOf(q) < 0) return false;
    }
    if (onlyFilled && getQty(it.sku) <= 0) return false;
    return true;
  }

  function lineSum(item, materialsBase) {
    if (!item) return 0;
    const q = getQty(item.sku);
    if (q <= 0) return 0;
    if (item.type === 'percent') return (materialsBase || 0) * q / 100;
    return q * (Number(item.price) || 0);
  }

  function computeTotals() {
    let materials = 0;
    let services = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type === 'percent') continue;
      const sum = getQty(it.sku) * (Number(it.price) || 0);
      if (it.section === 'Опции и работы') services += sum;
      else materials += sum;
    }
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type !== 'percent') continue;
      services += materials * getQty(it.sku) / 100;
    }
    return { materials: materials, services: services, total: materials + services };
  }

  function priceHint(it) {
    if (it.type === 'percent') return 'процент от стоимости материалов';
    if (it.type === 'per_cm') return 'цена за см';
    return 'цена за ' + (it.unit || 'шт');
  }

  function renderTable() {
    if (!specBody) return;

    const groups = [];
    const bySection = {};
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!itemMatches(it)) continue;
      const sec = it.section || 'Прочее';
      if (!bySection[sec]) {
        bySection[sec] = { section: sec, items: [] };
        groups.push(bySection[sec]);
      }
      bySection[sec].items.push(it);
    }

    const totals = computeTotals();
    let html = '';

    for (let g = 0; g < groups.length; g++) {
      const group = groups[g];
      const filledInSection = group.items.filter(function (it) { return getQty(it.sku) > 0; }).length;
      html += '<tr class="section-row"><td colspan="6"><span class="section-label">' +
        escapeHtml(group.section) +
        '<span class="section-count">' + filledInSection + ' / ' + group.items.length + '</span>' +
        '</span></td></tr>';

      for (let k = 0; k < group.items.length; k++) {
        const it = group.items[k];
        const q = getQty(it.sku);
        const sum = lineSum(it, totals.materials);
        const qtyValue = q > 0 ? String(q).replace('.', ',') : '';
        html += '<tr class="item-row' + (q > 0 ? ' row-filled' : '') + '" data-sku="' + escapeHtml(it.sku) + '">' +
          '<td class="col-sku">' + escapeHtml(it.sku) + '</td>' +
          '<td class="col-name"><span class="name-main">' + escapeHtml(it.name) + '</span>' +
            '<span class="name-sub">' + escapeHtml(priceHint(it)) + '</span></td>' +
          '<td class="col-unit">' + escapeHtml(it.unit || 'шт') + '</td>' +
          '<td class="col-price">' + escapeHtml(fmtPrice(it)) + '</td>' +
          '<td class="col-qty"><input class="qty-input" type="number" min="0" step="any" inputmode="decimal" data-sku="' +
            escapeHtml(it.sku) + '" value="' + escapeHtml(qtyValue) + '" /></td>' +
          '<td class="col-sum"><span class="sum-cell">' + escapeHtml(fmtMoney(sum)) + '</span></td>' +
        '</tr>';
      }
    }

    specBody.innerHTML = html;

    const hasVisible = groups.length > 0;
    if (emptyState) emptyState.classList.toggle('show', !hasVisible);

    // nav counters (filled positions per section)
    const counts = {
      'all': 0,
      'Нижние модули': 0,
      'Верхние модули': 0,
      'Столешница и фартук': 0,
      'Опции и работы': 0
    };
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (getQty(it.sku) <= 0) continue;
      counts['all']++;
      if (counts[it.section] != null) counts[it.section]++;
    }
    const setCount = function (id, val) {
      const el = $(id);
      if (el) el.textContent = String(val);
    };
    setCount('count-all', counts['all']);
    setCount('count-bottom', counts['Нижние модули']);
    setCount('count-top', counts['Верхние модули']);
    setCount('count-top2', counts['Столешница и фартук']);
    setCount('count-opt', counts['Опции и работы']);
  }

  function renderSummary(totals) {
    const sum = totals || computeTotals();
    const filled = filledCount();

    const setText = function (id, text) {
      const el = $(id);
      if (el) el.textContent = text;
    };

    setText('statItems', filled);
    setText('statTotal', items.length);
    setText('statMaterials', fmtMoney(sum.materials));
    setText('statServices', fmtMoney(sum.services));
    setText('statTotalSum', fmtMoney(sum.total));
    setText('footerMaterials', fmtMoney(sum.materials));
    setText('footerServices', fmtMoney(sum.services));
    setText('footerTotal', fmtMoney(sum.total));
    setText('statNote', filled > 0 ? 'Включая материалы и работы' : 'Введите размеры, чтобы увидеть расчёт');
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
        ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function renderPriceStatus() {
    const status = $('priceStatus');
    if (status) status.textContent = priceSourceLabel;
    const meta = $('priceMeta');
    if (meta) {
      let text = 'Позиций: ' + items.length;
      const when = fmtDateTime(priceUpdatedAt);
      if (when) text += ' · обновлено ' + when;
      meta.textContent = text;
      meta.title = priceSourceUrl || '';
    }
  }

  function refreshTotalsUI() {
    const totals = computeTotals();
    const rows = specBody ? specBody.querySelectorAll('tr.item-row[data-sku]') : [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const sku = row.getAttribute('data-sku');
      const it = findItemBySku(sku);
      const cell = row.querySelector('.sum-cell');
      if (cell && it) cell.textContent = fmtMoney(lineSum(it, totals.materials));
      const q = getQty(sku);
      if (q > 0) row.classList.add('row-filled');
      else row.classList.remove('row-filled');
    }
    renderSummary(totals);
  }

  function render() {
    renderTable();
    renderSummary();
    renderPriceStatus();
  }

  // -------------------- Events --------------------
  function bindEvents() {
    // make numeric inputs easier to edit
    document.addEventListener('focusin', function (e) {
      const t = e.target;
      if (t && t.tagName === 'INPUT' && t.type === 'number') {
        try { t.select(); } catch (err) {}
      }
    });

    // nav filter
    const navItems = document.querySelectorAll('.nav-item[data-filter]');
    for (let i = 0; i < navItems.length; i++) {
      navItems[i].addEventListener('click', function () {
        const filter = this.getAttribute('data-filter') || 'all';
        activeFilter = filter;
        for (let k = 0; k < navItems.length; k++) navItems[k].classList.remove('active');
        this.classList.add('active');
        saveState();
        renderTable();
      });
    }

    // search
    const searchInput = $('searchInput');
    searchInput.value = searchQuery;
    searchInput.addEventListener('input', function () {
      searchQuery = this.value;
      saveState();
      renderTable();
    });

    // only filled
    const onlyFilledEl = $('onlyFilled');
    onlyFilledEl.checked = onlyFilled;
    onlyFilledEl.addEventListener('change', function () {
      onlyFilled = !!this.checked;
      saveState();
      renderTable();
    });

    // quantity inputs (delegation)
    specBody.addEventListener('input', function (e) {
      const target = e.target;
      if (!target || !target.classList || !target.classList.contains('qty-input')) return;
      const sku = target.getAttribute('data-sku');
      if (!sku) return;
      const val = toNumber(target.value);
      if (val > 0) quantities[sku] = val;
      else delete quantities[sku];
      saveState();
      // if filtering to only filled, we need full rerender when item becomes empty
      if (onlyFilled) {
        renderTable();
        renderSummary();
      } else {
        refreshTotalsUI();
      }
    });

    // prevent scroll-wheel changing number inputs accidentally
    specBody.addEventListener('wheel', function (e) {
      const t = e.target;
      if (t && t.classList && t.classList.contains('qty-input') && document.activeElement === t) {
        t.blur();
      }
    }, { passive: true });

    // reset
    $('btnReset').addEventListener('click', function () {
      if (!confirm('Сбросить все количества и параметры к значениям по умолчанию?')) return;
      quantities = {};
      $('paramLength').value = 300;
      $('paramTopLength').value = 240;
      $('paramApronHeight').value = 60;
      $('paramTopHeight').value = '72';
      $('optSink').checked = true;
      $('optCooktop').checked = true;
      $('optCornerBottom').checked = false;
      $('optCornerTop').checked = false;
      saveState();
      render();
      applyParamsToQuantities({ silent: true, normalizeFields: true });
      clearTimeout(showToast._t);
      toastEl.className = 'toast';
      showToast('Расчёт сброшен', 'success');
    });

    // print
    $('btnPrint').addEventListener('click', function () {
      window.print();
    });

    // apply params
    $('btnApply').addEventListener('click', function () {
      applyParamsToQuantities({ silent: false, normalizeFields: true });
    });

    // live apply on param changes (so user sees calculation update)
    const paramIds = ['paramLength','paramTopLength','paramApronHeight','paramTopHeight','optSink','optCooktop','optCornerBottom','optCornerTop'];
    for (let p = 0; p < paramIds.length; p++) {
      (function(pid){
        const el = $(pid);
        if (!el) return;
        const handler = function () { applyParamsToQuantities({ silent: true, normalizeFields: false }); };
        el.addEventListener('change', handler);
        if (el.type === 'number' || el.tagName === 'SELECT') {
          el.addEventListener('input', function () {
            clearTimeout(el._t);
            el._t = setTimeout(handler, 200);
          });
        }
        if (el.type === 'checkbox') {
          el.addEventListener('change', handler);
        }
        // Enter applies immediately
        el.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            clearTimeout(el._t);
            applyParamsToQuantities({ silent: false, normalizeFields: true });
          }
        });
      })(paramIds[p]);
    }

    // file upload
    $('priceFile').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      handlePriceFile(file);
      // reset input so same file can be selected again
      e.target.value = '';
    });

    // online refresh from Yandex Disk
    const refreshBtn = $('btnRefreshPrice');
    if (refreshBtn) refreshBtn.addEventListener('click', refreshPriceFromYandex);
  }

  function setActiveNavUI() {
    const navItems = document.querySelectorAll('.nav-item[data-filter]');
    for (let i = 0; i < navItems.length; i++) {
      const f = navItems[i].getAttribute('data-filter');
      if (f === activeFilter) navItems[i].classList.add('active');
      else navItems[i].classList.remove('active');
    }
  }

  // -------------------- Params -> quantities --------------------
  function findItemBySku(sku) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].sku === sku) return items[i];
    }
    return null;
  }

  function setQty(sku, value) {
    if (!findItemBySku(sku)) return;
    const v = Number(value);
    if (isFinite(v) && v > 0) quantities[sku] = Math.round(v * 100) / 100;
    else delete quantities[sku];
  }

    function getParamNumber(id) {
    const el = $(id);
    if (!el) return 0;
    const raw = String(el.value == null ? '' : el.value).trim();
    if (raw === '') return 0;
    const n = Number(raw.replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) return n;
    const n2 = (typeof el.valueAsNumber === 'number' && !isNaN(el.valueAsNumber)) ? el.valueAsNumber : 0;
    return Math.max(0, n2);
  }

  function getQty(sku) {
    const v = Number(quantities[sku]);
    return isFinite(v) && v > 0 ? v : 0;
  }

  function applyParamsToQuantities(options) {
    const opts = options || {};
    const silent = !!opts.silent;
    const normalizeFields = !!opts.normalizeFields;

    const length = getParamNumber('paramLength');
    const topLength = getParamNumber('paramTopLength');
    const apronH = getParamNumber('paramApronHeight');
    const hasSink = $('optSink').checked;
    const hasCooktop = $('optCooktop').checked;
    const hasCornerBottom = $('optCornerBottom').checked;
    const hasCornerTop = $('optCornerTop').checked;

    // Determine base bottom length allocation
    const sinkLen = hasSink ? 60 : 0;
    const cookLen = hasCooktop ? 60 : 0;
    const reserved = sinkLen + cookLen;
    const baseLen = Math.max(0, length - reserved);

    // Bottom modules
    setQty('NM-01', baseLen);
    // NM-02 (drawers) manual
    setQty('NM-03', hasSink ? sinkLen : 0);
    setQty('NM-04', hasCooktop ? cookLen : 0);
    setQty('NM-05', hasCornerBottom ? 1 : 0);
    setQty('NM-06', length > 0 ? (getQty('NM-06') > 0 ? getQty('NM-06') : 1) : 0);

    // Top modules
    setQty('VM-01', topLength);
    // VM-02 manual
    setQty('VM-03', hasCornerTop ? 1 : 0);

    // Countertop & plinth match bottom length
    if (getQty('ST-02') > 0) {
      setQty('ST-02', length);
      // keep ST-01 as-is
    } else {
      setQty('ST-01', length);
    }
    setQty('ST-03', length);

    // Apron
    const apronRun = topLength > 0 ? topLength : length;
    if (apronRun > 0 && apronH > 0) {
      const st04 = getQty('ST-04');
      const st05 = getQty('ST-05');
      if (st04 === 0 && st05 === 0) {
        setQty('ST-04', apronRun);
      } else {
        if (st04 > 0) setQty('ST-04', apronRun);
        if (st05 > 0) setQty('ST-05', apronRun);
      }
    } else {
      if (apronRun === 0) { setQty('ST-04', 0); setQty('ST-05', 0); }
    }

    // Hardware defaults
    if (length > 0) {
      if (getQty('OP-01') === 0) setQty('OP-01', Math.max(4, Math.round(length / 60) * 2)); // handles
      if (getQty('OP-02') === 0) setQty('OP-02', Math.max(4, Math.round(length / 60) * 2)); // hinges
      if (getQty('OP-05') === 0 && topLength > 0) setQty('OP-05', Math.max(1, Math.round(topLength / 100))); // LED meters
      const mount = findItemBySku('OP-06');
      if (mount && getQty('OP-06') === 0) setQty('OP-06', Number(mount.price) || 12);
    } else {
      setQty('OP-01', 0);
      setQty('OP-02', 0);
      setQty('OP-05', 0);
      setQty('OP-06', 0);
    }

    // Sync parameter fields only when explicitly requested (e.g. button click).
    // Do NOT overwrite while user is typing (it breaks input).
    if (normalizeFields) {
      const active = document.activeElement;
      if (active !== $('paramLength')) $('paramLength').value = String(length);
      if (active !== $('paramTopLength')) $('paramTopLength').value = String(topLength);
      if (active !== $('paramApronHeight')) $('paramApronHeight').value = String(apronH);
    }

    saveState();
    render();
    pulseQtyInputs(['NM-01','NM-03','NM-04','NM-05','NM-06','VM-01','VM-03','ST-01','ST-02','ST-03','ST-04','ST-05','OP-01','OP-02','OP-05','OP-06']);

    if (!silent) {
      const hasAnyPrice = items.some(function(it){ return Number(it.price) > 0; });
      const hasAnyQty = filledCount() > 0;
      if (hasAnyQty && !hasAnyPrice) {
        showToast('Параметры применены, но в загруженном прайсе цены = 0 ₽. Загрузите прайс с заполненной колонкой «Цена».', 'error');
      } else {
        showToast('Параметры применены к спецификации. Сумма пересчитана.', 'success');
      }
    }
  }


  function cssEscape(v) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(v);
    return String(v).replace(/[^a-zA-Z0-9_\-]/g, function (ch) { return '\\' + ch; });
  }

  function pulseQtyInputs(skus) {
    for (let i = 0; i < skus.length; i++) {
      const input = specBody.querySelector('.qty-input[data-sku="' + cssEscape(skus[i]) + '"]');
      if (input && input.value) {
        input.classList.add('just-applied');
        (function (el) { setTimeout(function () { el.classList.remove('just-applied'); }, 700); })(input);
      }
    }
  }
// -------------------- Price file import --------------------
  function handlePriceFile(file) {
    const name = file.name || 'прайс';
    const ext = (name.split('.').pop() || '').toLowerCase();

    if (ext === 'json') {
      readAsText(file).then(function (text) {
        try {
          const parsed = JSON.parse(text);
          const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : null);
          if (!arr) throw new Error('JSON должен быть массивом позиций или объектом {items: [...]}');
          const normalized = normalizeItems(arr);
          if (normalized.length === 0) throw new Error('Не найдено ни одной позиции в файле.');
          applyNewPrice(normalized, 'Файл: ' + name);
        } catch (err) {
          console.error(err);
          showToast('Ошибка чтения JSON: ' + (err && err.message ? err.message : err), 'error');
        }
      }).catch(function (err) {
        console.error(err);
        showToast('Не удалось прочитать файл: ' + (err && err.message ? err.message : err), 'error');
      });
      return;
    }

    if (ext === 'csv') {
      readAsText(file).then(function (text) {
        try {
          const normalized = parseCSV(text);
          if (normalized.length === 0) throw new Error('Не найдено ни одной позиции в CSV.');
          applyNewPrice(normalized, 'Файл: ' + name);
        } catch (err) {
          console.error(err);
          showToast('Ошибка чтения CSV: ' + (err && err.message ? err.message : err), 'error');
        }
      }).catch(function (err) {
        console.error(err);
        showToast('Не удалось прочитать файл: ' + (err && err.message ? err.message : err), 'error');
      });
      return;
    }

    if (ext === 'xlsx' || ext === 'xls') {
      readAsArrayBuffer(file).then(function (buf) {
        try {
          const normalized = parsePriceWorkbook(buf);
          applyNewPrice(normalized, 'Файл: ' + name);
        } catch (err) {
          console.error(err);
          showToast('Ошибка чтения Excel: ' + (err && err.message ? err.message : err), 'error');
        }
      }).catch(function (err) {
        console.error(err);
        showToast('Не удалось прочитать файл: ' + (err && err.message ? err.message : err), 'error');
      });
      return;
    }

    showToast('Неподдерживаемый формат. Используйте .xlsx, .csv или .json', 'error');
  }

  // Парсинг книги Excel в массив позиций прайса.
  function parsePriceWorkbook(buf) {
    if (typeof XLSX === 'undefined') throw new Error('Библиотека для чтения Excel не загружена.');
    // sheetRows ограничивает чтение: в прайсе бывает указан фиктивный диапазон A1:D1048576.
    const wb = XLSX.read(buf, { type: 'array', sheetRows: 500 });
    const firstSheetName = wb.SheetNames && wb.SheetNames[0];
    if (!firstSheetName) throw new Error('В книге нет листов.');
    const ws = wb.Sheets[firstSheetName];
    if (!ws) throw new Error('Не удалось прочитать лист Excel.');

    let normalized = [];

    // 1) Самый надёжный способ: сканируем реальные ячейки листа.
    // Это обходит проблему, когда в xlsx у листа указан диапазон A1:D1048576,
    // из-за чего sheet_to_json пытается обработать миллион строк и падает.
    try {
      normalized = normalizeItems(mapSheetByCells(ws));
    } catch (e0) {
      console.warn('Cell scan parse failed, will try sheet_to_json', e0);
    }

    // 2) Fallback: AOA
    if (normalized.length === 0) {
      try {
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true, blankrows: false });
        normalized = normalizeItems(mapAOARows(aoa));
      } catch (e1) {
        console.warn('AOA parse failed, fallback to object parse', e1);
      }
    }

    // 3) Fallback: object mode
    if (normalized.length === 0) {
      try {
        const rows = XLSX.utils.sheet_to_json(ws, { defval: null, raw: true, blankrows: false });
        normalized = normalizeItems(mapSheetRows(rows));
      } catch (e2) {
        console.warn('Object parse failed', e2);
      }
    }

    if (normalized.length === 0) throw new Error('Не удалось распознать позиции. Нужны колонки: Артикул, Наименование, Ед., Цена.');
    return normalized;
  }

  // -------------------- Онлайн-обновление прайса (Яндекс.Диск) --------------------
  function setRefreshButtonBusy(busy) {
    const btn = $('btnRefreshPrice');
    if (!btn) return;
    const label = $('btnRefreshPriceText');
    btn.disabled = !!busy;
    if (busy) btn.classList.add('is-loading');
    else btn.classList.remove('is-loading');
    if (label) label.textContent = busy ? 'Обновление…' : 'Обновить данные';
  }

  async function refreshPriceFromYandex() {
    if (typeof fetch !== 'function') {
      showToast('Браузер не поддерживает загрузку данных из интернета.', 'error');
      return;
    }
    setRefreshButtonBusy(true);
    showToast('Загружаем прайс с Яндекс.Диска…');
    try {
      // 1) Получаем прямую ссылку на файл через публичное API Яндекс.Диска.
      const apiUrl = YANDEX_DOWNLOAD_API + encodeURIComponent(PUBLIC_PRICE_URL);
      const infoRes = await fetch(apiUrl, { cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!infoRes.ok) throw new Error('сервис вернул код ' + infoRes.status);
      const info = await infoRes.json();
      const href = info && (info.href || (info.file && info.file.href));
      if (!href) throw new Error('не удалось получить ссылку на файл');

      // 2) Скачиваем сам файл Excel.
      // referrerPolicy обязателен: Яндекс.Диск отдаёт 403, если браузер прислал Referer.
      const fileRes = await fetch(href, { cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!fileRes.ok) throw new Error('файл не скачался (код ' + fileRes.status + ')');
      const buf = await fileRes.arrayBuffer();
      if (!buf || buf.byteLength < 1000) throw new Error('получен пустой файл');

      // 3) Разбираем и применяем (старый прайс сохраняется при любой ошибке).
      const normalized = parsePriceWorkbook(buf);
      applyNewPrice(normalized, 'Яндекс.Диск · Прайс1.xlsx', {
        updatedAt: new Date().toISOString(),
        source: PUBLIC_PRICE_URL
      });
    } catch (err) {
      console.error(err);
      showToast('Не удалось обновить данные: ' + (err && err.message ? err.message : err) +
        '. Проверьте интернет или загрузите файл вручную.', 'error');
    } finally {
      setRefreshButtonBusy(false);
    }
  }

  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(reader.error || 'Ошибка чтения'); };
      reader.readAsText(file, 'utf-8');
    });
  }
  function readAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || 'Ошибка чтения'); };
      reader.readAsArrayBuffer(file);
    });
  }

  function mapAOARows(aoa) {
    // Parse array-of-arrays (handles sheets with title/section rows before header)
    const out = [];
    let headerIdx = -1;
    let colSku = -1, colName = -1, colUnit = -1, colPrice = -1, colSection = -1;
    let currentSection = 'Прочее';

    function cellStr(v) { return v === null || v === undefined ? '' : String(v).trim(); }
    function lower(v) { return cellStr(v).toLowerCase(); }

    // Find header row
    for (let i = 0; i < aoa.length; i++) {
      const row = aoa[i] || [];
      let hasName = false, hasPrice = false;
      for (let c = 0; c < row.length; c++) {
        const v = lower(row[c]);
        if (v === 'наименование' || v === 'название' || v === 'name' || v === 'позиция') hasName = true;
        if (v === 'цена' || v === 'price' || v === 'стоимость' || v.indexOf('цена') >= 0) hasPrice = true;
      }

      // Section heading that appears BEFORE the header row (e.g. "1. Нижние модули...")
      if (!(hasName && hasPrice)) {
        const cells = [];
        for (let c = 0; c < row.length; c++) {
          const v = cellStr(row[c]);
          if (v !== '') cells.push(v);
        }
        if (cells.length === 1) {
          const v = cells[0];
          if (/^\d+\.\s+/.test(v) || /модули|столешниц|фартук|опции|работы|корпус|фасад/i.test(v)) {
            currentSection = v.replace(/^\d+\.\s*/, '').replace(/\(.*?\)/g, '').trim() || currentSection;
          }
        }
      }

      if (hasName && hasPrice) {
        headerIdx = i;
        for (let c = 0; c < row.length; c++) {
          const v = lower(row[c]);
          if (colSku < 0 && (v === 'артикул' || v === 'sku' || v === 'код' || v === 'code' || v === 'арт')) colSku = c;
          if (colName < 0 && (v === 'наименование' || v === 'название' || v === 'name' || v === 'позиция')) colName = c;
          if (colUnit < 0 && (v === 'ед.' || v === 'ед' || v === 'единица' || v === 'unit' || v.indexOf('ед') === 0)) colUnit = c;
          if (colPrice < 0 && (v === 'цена' || v === 'price' || v === 'стоимость' || v.indexOf('цена') >= 0)) colPrice = c;
          if (colSection < 0 && (v === 'раздел' || v === 'категория' || v === 'section' || v === 'группа')) colSection = c;
        }
        break;
      }
    }

    // Fallback: no header found, guess by position (A=sku,B=name,C=unit,D=price)
    if (headerIdx === -1) {
      colSku = 0; colName = 1; colUnit = 2; colPrice = 3;
      headerIdx = -1;
    }

    for (let i = headerIdx + 1; i < aoa.length; i++) {
      const row = aoa[i] || [];
      const nonEmpty = [];
      for (let c = 0; c < row.length; c++) {
        const v = cellStr(row[c]);
        if (v !== '') nonEmpty.push({ c: c, v: v });
      }
      if (nonEmpty.length === 0) continue;

      // Section heading row (single non-empty cell)
      if (nonEmpty.length === 1) {
        const v = nonEmpty[0].v;
        if (/^\d+\.\s+/.test(v) || /модули|столешниц|фартук|опции|работы|корпус|фасад/i.test(v)) {
          currentSection = v.replace(/^\d+\.\s*/, '').replace(/\(.*?\)/g, '').trim() || currentSection;
          continue;
        }
      }

      const sku = colSku >= 0 ? cellStr(row[colSku]) : '';
      const name = colName >= 0 ? cellStr(row[colName]) : '';
      const unit = colUnit >= 0 ? cellStr(row[colUnit]) : '';
      let price = colPrice >= 0 ? row[colPrice] : null;
      const section = colSection >= 0 ? cellStr(row[colSection]) : '';

      if (!name) continue;
      const lname = name.toLowerCase();
      if (lname === 'наименование' || lname === 'название') continue;

      // "цена скрыта" / hidden price -> keep as 0 but still import the row
      if (typeof price === 'string') {
        const pLower = price.toLowerCase().trim();
        if (pLower === 'цена скрыта' || pLower === 'скрыта' || pLower === 'hidden' || pLower === '-') {
          price = 0;
        }
      }

      out.push({
        section: section || currentSection,
        sku: sku,
        name: name,
        unit: unit,
        price: price
      });
    }
    return out;
  }
  function mapSheetRows(rows) {
    // rows are objects from sheet_to_json; try to detect columns flexibly
    const out = [];
    let currentSection = 'Прочее';
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const keys = Object.keys(row);
      if (keys.length === 0) continue;

      // Build a normalized map of keys
      const lower = {};
      for (let k = 0; k < keys.length; k++) {
        lower[String(keys[k]).toLowerCase().trim()] = row[keys[k]];
      }

      // Try to find values by common header names
      const sku = pick(lower, row, ['артикул', 'sku', 'код', 'code', 'арт']);
      const name = pick(lower, row, ['наименование', 'название', 'name', 'позиция', 'описание']);
      const unit = pick(lower, row, ['ед.', 'ед', 'единица', 'unit', 'units', 'ед изм', 'ед. изм.']);
      const price = pick(lower, row, ['цена, ₽', 'цена', 'price', 'стоимость', 'руб', 'цена руб']);
      const section = pick(lower, row, ['раздел', 'категория', 'section', 'category', 'группа']);

      // Detect section header rows: a row where only first column has text like "1. Нижние модули..."
      const values = keys.map(function (k) { return row[k]; }).filter(function (v) { return v !== null && v !== undefined && String(v).trim() !== ''; });
      if (values.length === 1) {
        const v = String(values[0]).trim();
        if (/^\d+\.\s+/.test(v) || /модули|столешниц|фартук|опции|работы|корпус|фасад|столешница/i.test(v)) {
          currentSection = v.replace(/^\d+\.\s*/, '').replace(/\(.*?\)/g, '').trim() || currentSection;
          continue;
        }
      }

      if (!name && !sku && !price) continue;

      out.push({
        section: section ? String(section).trim() : currentSection,
        sku: sku != null ? String(sku).trim() : '',
        name: name != null ? String(name).trim() : '',
        unit: unit != null ? String(unit).trim() : '',
        price: price
      });
    }
    return out;
  }

  function mapSheetByCells(ws) {
    // Fallback parser: iterate actual cell addresses (ignores bad !ref ranges)
    if (!ws || typeof ws !== 'object') return [];

    const rows = {}; // rowNum -> {colNum: value}
    let maxRow = 0;

    for (const addr in ws) {
      if (!Object.prototype.hasOwnProperty.call(ws, addr)) continue;
      if (addr[0] === '!') continue; // metadata
      const m = addr.match(/^([A-Z]+)(\d+)$/i);
      if (!m) continue;
      const col = colLettersToNum(m[1].toUpperCase());
      const row = parseInt(m[2], 10);
      if (!row || !col) continue;
      const cell = ws[addr];
      let v = cell && Object.prototype.hasOwnProperty.call(cell, 'v') ? cell.v : (cell ? cell.w : null);
      if (v === undefined) v = null;
      if (!rows[row]) rows[row] = {};
      rows[row][col] = v;
      if (row > maxRow) maxRow = row;
    }

    if (maxRow === 0) return [];

    // Build AOA in a reasonable range (limit to avoid huge sheets)
    const aoa = [];
    const limit = Math.min(maxRow, 5000);
    for (let r = 1; r <= limit; r++) {
      const rowObj = rows[r] || {};
      const cols = Object.keys(rowObj).map(function (k) { return parseInt(k, 10); });
      if (cols.length === 0) { aoa.push([]); continue; }
      let maxCol = 0;
      for (let i = 0; i < cols.length; i++) if (cols[i] > maxCol) maxCol = cols[i];
      maxCol = Math.min(maxCol, 30); // safety
      const arr = [];
      for (let c = 1; c <= maxCol; c++) arr.push(Object.prototype.hasOwnProperty.call(rowObj, c) ? rowObj[c] : null);
      aoa.push(arr);
    }

    return mapAOARows(aoa);
  }

  function colLettersToNum(letters) {
    let n = 0;
    for (let i = 0; i < letters.length; i++) {
      n = n * 26 + (letters.charCodeAt(i) - 64);
    }
    return n;
  }

  function pick(lowerMap, row, candidates) {
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (Object.prototype.hasOwnProperty.call(lowerMap, c) && lowerMap[c] != null && String(lowerMap[c]).trim() !== '') {
        return lowerMap[c];
      }
    }
    // fuzzy: try partial match
    const keys = Object.keys(lowerMap);
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      for (let j = 0; j < keys.length; j++) {
        if (keys[j].indexOf(c) >= 0 && lowerMap[keys[j]] != null && String(lowerMap[keys[j]]).trim() !== '') {
          return lowerMap[keys[j]];
        }
      }
    }
    return null;
  }

  function parseCSV(text) {
    // simple CSV parser with auto-delimiter
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const nonEmpty = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() !== '') nonEmpty.push(lines[i]);
    }
    if (nonEmpty.length === 0) return [];
    const delim = detectDelimiter(nonEmpty[0]);
    const header = splitCSVLine(nonEmpty[0], delim);
    const rows = [];
    for (let i = 1; i < nonEmpty.length; i++) {
      const cols = splitCSVLine(nonEmpty[i], delim);
      const obj = {};
      for (let c = 0; c < header.length; c++) {
        obj[header[c]] = cols[c] !== undefined ? cols[c] : '';
      }
      rows.push(obj);
    }
    return normalizeItems(mapSheetRows(rows));
  }

  function detectDelimiter(line) {
    const candidates = [';', '\t', ','];
    let best = ',';
    let bestCount = -1;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      let count = 0;
      for (let j = 0; j < line.length; j++) if (line[j] === c) count++;
      if (count > bestCount) { bestCount = count; best = c; }
    }
    return best;
  }

  function splitCSVLine(line, delim) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === delim) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function applyNewPrice(newItems, label, meta) {
    // Preserve quantities for SKUs that still exist
    const newSkuSet = {};
    for (let i = 0; i < newItems.length; i++) newSkuSet[newItems[i].sku] = true;
    const nextQty = {};
    for (const sku in quantities) {
      if (Object.prototype.hasOwnProperty.call(quantities, sku) && newSkuSet[sku]) {
        nextQty[sku] = quantities[sku];
      }
    }
    const info = meta || {};
    items = newItems;
    quantities = nextQty;
    priceSourceLabel = label || 'Загруженный прайс';
    priceUpdatedAt = info.updatedAt || new Date().toISOString();
    priceSourceUrl = info.source || '';
    savePrice(items, priceSourceLabel, { updatedAt: priceUpdatedAt, source: priceSourceUrl });
    saveState();
    render();
    showToast('Прайс загружен: ' + (label || 'файл') + ' (' + items.length + ' позиций)', 'success');
  }


  // -------------------- Init --------------------
  function ensureDefaultParams() {
    const length = getParamNumber('paramLength');
    const topLength = getParamNumber('paramTopLength');
    const apronH = getParamNumber('paramApronHeight');
    if (length === 0 && topLength === 0 && apronH === 0) {
      $('paramLength').value = '300';
      $('paramTopLength').value = '240';
      $('paramApronHeight').value = '60';
      if (!$('paramTopHeight').value) $('paramTopHeight').value = '72';
      if (!$('optSink').checked && !$('optCooktop').checked && !$('optCornerBottom').checked && !$('optCornerTop').checked) {
        $('optSink').checked = true;
        $('optCooktop').checked = true;
      }
    }
  }

  function init() {
    loadState();

    // Load price: saved custom price > default
    const saved = loadSavedPrice();
    if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
      items = normalizeItems(saved.items);
      priceSourceLabel = saved.label || 'Загруженный прайс (сохранён)';
      priceUpdatedAt = saved.updatedAt || '';
      priceSourceUrl = saved.source || '';
    } else {
      items = normalizeItems(DEFAULT_ITEMS);
      priceSourceLabel = 'Встроенная копия прайса с Яндекс.Диска';
      priceUpdatedAt = '';
      priceSourceUrl = PUBLIC_PRICE_URL;
    }

    const hasAnyQty = Object.keys(quantities).length > 0;

    // Restore search input and filter UI
    $('searchInput').value = searchQuery || '';
    $('onlyFilled').checked = !!onlyFilled;
    setActiveNavUI();

    bindEvents();
    render();

    // If there are no quantities yet, make sure params are sane and apply them.
    if (!hasAnyQty) {
      ensureDefaultParams();
      applyParamsToQuantities({ silent: true, normalizeFields: true });
      clearTimeout(showToast._t);
      toastEl.className = 'toast';
    } else {
      const filled = filledCount();
      if (filled === 0) {
        ensureDefaultParams();
        applyParamsToQuantities({ silent: true, normalizeFields: true });
        clearTimeout(showToast._t);
        toastEl.className = 'toast';
      } else {
        render();
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
