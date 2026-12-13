'use strict';
/* Symptom Diary: everything is stored on this device only (localStorage). Nothing is sent anywhere. */

const KEY = 'symptomDiary.v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const parseYMD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYMD(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((parseYMD(b) - parseYMD(a)) / 864e5);
const fmtDate = s => parseYMD(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: s.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
const shortDate = s => { const d = parseYMD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length);

/* ---------- data ---------- */
function blank() {
  return { app: 'symptom-diary', schema: 1, diary: {}, intake: {}, intakeMeds: [], labs: [],
    settings: { medList: [], periodStarts: [], customSymptoms: [], lastBackup: null, hideInstall: false, created: new Date().toISOString() } };
}
function normalize(d) {
  const b = blank();
  d = Object.assign(b, d || {});
  d.settings = Object.assign(blank().settings, d.settings || {});
  for (const e of Object.values(d.diary || {})) for (const m of e.meals || []) if (!m.id) m.id = uid();
  return d;
}
let db;
try { db = normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { db = blank(); }

let saveTimer;
function writeNow() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(KEY, JSON.stringify(db)); flashSaved(); }
  catch (e) { toast('Could not save. Phone storage may be full.'); }
}
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(writeNow, 300); }
addEventListener('pagehide', writeNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) writeNow(); });

function flashSaved() { const s = $('#saved'); s.textContent = 'Saved ✓'; clearTimeout(flashSaved.t); flashSaved.t = setTimeout(() => s.textContent = '', 1500); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }

/* ---------- symptom lists ---------- */
const SYMS = [
  ['itch', 'Itching'], ['hives', 'Hives / welts'], ['flush', 'Flushing'], ['nose', 'Nose / sinus'], ['eyes', 'Itchy / watery eyes'],
  ['throat', 'Throat tight / hoarse'], ['breath', 'Wheeze / short of breath'], ['swell', 'Swelling'], ['head', 'Headache / migraine'],
  ['fog', 'Brain fog'], ['anx', 'Anxiety / panic'], ['heart', 'Racing heart'], ['dizzy', 'Dizzy on standing'], ['bloat', 'Bloating / gas'],
  ['bowel', 'Diarrhea / constipation'], ['nausea', 'Nausea / reflux'], ['fatigue', 'Fatigue'], ['pain', 'Joint / muscle pain'],
  ['insomnia', 'Poor sleep / insomnia'], ['bladder', 'Bladder urgency / pain']
];
const allSyms = () => SYMS.concat(db.settings.customSymptoms.map(c => [c.k, c.label]));
const symLabel = k => (allSyms().find(s => s[0] === k) || [k, k])[1];
const DANGER = ['throat', 'breath', 'swell'];

/* ---------- intake definition (from the intake questionnaire) ---------- */
const YNM = ['Yes', 'No', 'Maybe'];
const INTAKE_SYMS = [
  ['itch', 'Itching (where?)'], ['hives', 'Hives / welts'], ['flush', 'Flushing / red face or chest'],
  ['nose', 'Runny or stuffy nose, sneezing, post-nasal drip'], ['eyes', 'Itchy / watery eyes'],
  ['throat', 'Throat tightness, hoarseness, trouble swallowing'], ['breath', 'Wheezing / short of breath'],
  ['swell', 'Swelling (lips, eyes, face, hands)'], ['head', 'Headache / migraine'], ['fog', 'Brain fog, poor concentration'],
  ['anx', 'Anxiety, sudden panic, insomnia'], ['heart', 'Heart racing / palpitations'], ['dizzy', 'Dizziness or near-fainting on standing'],
  ['lowbp', 'Low blood pressure'], ['bloat', 'Bloating, gas'], ['bowel', 'Diarrhea / constipation / alternating'],
  ['nausea', 'Nausea, reflux, stomach pain'], ['fatigue', 'Fatigue'], ['pain', 'Joint / muscle pain'],
  ['period', 'Painful / heavy periods, PMS'], ['temp', 'Heat or cold intolerance'], ['bladder', 'Bladder urgency / pain']
];
const FREQ = ['Never', 'Rarely', 'Monthly', 'Weekly', 'Daily', 'Constant'];

const INTAKE = [
  { id: 'A', title: 'Basics and timeline', q: [
    ['A1', 't', 'Age'], ['A2', 't', 'Sex'], ['A3', 't', 'Height / weight'], ['A4', 't', 'Any recent weight change?'],
    ['A5', 'ta', 'When did the reactions start? Gradually or suddenly?'],
    ['A6', 'ta', 'What was happening in your life around then?', 'Move, new job, illness, pregnancy, surgery, new medication, stress, water leak, COVID or another infection'],
    ['A7', 'seg', 'Over the past 1–2 years it has been…', null, ['Worse', 'Better', 'Stable', 'Up & down']],
    ['A8', 'ta', 'Were you ever noticeably better for a stretch? What was different?', 'Vacation, pregnancy, a certain diet, a different home, a season'],
    ['A9', 'ta', 'Family members with allergies, hives, asthma, migraines, flushing, mast cell disease, autoimmune disease, hypermobility, or "sensitive to everything"?']
  ] },
  { id: 'B', title: 'Symptoms', q: [
    ['B_table', 'symtable', 'Rate each symptom: how bad (0–10) and how often'],
    ['B_ana', 'seg', 'Have you ever had anaphylaxis? (throat closing, breathing trouble, fainting, whole-body reaction)', null, YNM],
    ['B_er', 't', 'ER visits for reactions? When?'],
    ['B_epi', 'seg', 'Do you carry epinephrine (EpiPen / Auvi-Q)?', null, ['Yes', 'No']]
  ] },
  { id: 'C', title: 'Triggers', q: [
    ['C_food', 'ta', 'Which foods seem to trigger symptoms?', 'Aged cheese, wine/beer, leftovers, fermented foods, tomato, chocolate, citrus, strawberries, fish/shellfish, spinach, avocado, vinegar, cured meat?'],
    ['C_speed', 'seg', 'How soon after eating do symptoms start?', null, ['Minutes', '30–60 min', 'Hours', 'Next day', 'Not sure']],
    ['C_alc', 'ta', 'Alcohol: any amount? How do you react to a single drink?'],
    ['C_heat', 'seg', 'Heat (hot showers, sauna, summer)', null, YNM], ['C_cold', 'seg', 'Cold', null, YNM],
    ['C_ex', 'seg', 'Exercise (especially after eating)', null, YNM],
    ['C_fric', 'seg', 'Friction or pressure (tight clothes; scratching leaves raised welts)', null, YNM],
    ['C_sun', 'seg', 'Sunlight', null, YNM], ['C_stress', 'seg', 'Stress or strong emotions', null, YNM],
    ['C_smell', 'seg', 'Smells: perfume, cleaning products, smoke, gasoline', null, YNM], ['C_sleep', 'seg', 'Sleep loss', null, YNM],
    ['C_cycle', 'seg', 'Menstrual cycle', null, YNM], ['C_cycleN', 't', 'If yes: worse around ovulation (mid-cycle) or the week before your period?'],
    ['C_meds', 'seg', 'Medications: NSAIDs (ibuprofen, aspirin), opioids, antibiotics', null, YNM],
    ['C_place', 'seg', 'Specific places (home, work, a certain room)? Better when traveling?', null, YNM],
    ['C_season', 'seg', 'Seasons / pollen', null, YNM], ['C_animal', 'seg', 'Animals', null, YNM], ['C_dust', 'seg', 'Dust', null, YNM],
    ['C_inf', 'seg', 'Worse during colds or infections', null, YNM], ['C_sting', 'seg', 'Severe reactions to insect stings', null, YNM],
    ['C_notes', 'ta', 'Details for any Yes or Maybe above']
  ] },
  { id: 'D', title: 'Gut', q: [
    ['D1', 'ta', 'Bloating after meals? How soon? Worse with beans, onions, garlic, fiber?'],
    ['D2', 'ta', 'Bowel habits: how often, and consistency', 'Bristol scale: 1 = hard lumps, 4 = smooth and soft, 7 = watery'],
    ['D3', 'ta', 'Reflux or heartburn? On PPIs (omeprazole etc.) or antacids now or in the past? How long?'],
    ['D4', 'ta', 'Antibiotic courses in the last 2 years? Food poisoning, traveler\'s diarrhea, C. diff?'],
    ['D5', 'ta', 'Gallbladder removed? Any GI diagnoses (IBS, IBD, celiac, H. pylori, SIBO)?'],
    ['D6', 'seg', 'Are food sensitivities growing over time?', null, YNM],
    ['D7', 'ta', 'Current probiotics or fermented foods? Which products / strains?']
  ] },
  { id: 'E', title: 'Medications and supplements', q: [
    ['E_table', 'medtable', 'Everything you take now: exact name, dose, times per day, since when, does it help?'],
    ['E1', 't', 'Birth control or hormone therapy? Type?'],
    ['E2', 'ta', 'Antidepressants, sleep meds, blood pressure meds, thyroid meds?'],
    ['E3', 'ta', 'Anything on the DAO-blocker list? (NAC, metoclopramide, verapamil, amitriptyline, Augmentin, etc.)'],
    ['E4', 'ta', 'Supplements tried before: what helped, what made you worse?'],
    ['E5', 'ta', 'Have you tried famotidine (Pepcid) alongside your antihistamine? Cromolyn? Ketotifen? Montelukast? What happened?']
  ] },
  { id: 'F', title: 'Hormones', q: [
    ['F1', 'ta', 'Cycle regular? Length? Heavy bleeding, clots, painful periods, breast tenderness, PMS/PMDD?'],
    ['F2', 'ta', 'Do symptoms track your cycle? Which days are worst?'],
    ['F3', 'ta', 'Ever pregnant? Were symptoms better during pregnancy?'],
    ['F4', 'ta', 'Perimenopause signs: hot flashes, irregular cycles, sleep changes?'],
    ['F5', 'ta', 'Thyroid history? Cold intolerance, hair thinning, weight changes?']
  ] },
  { id: 'G', title: 'Environment', q: [
    ['G1', 'ta', 'Home age? Any water damage, leaks, flooding, musty smells, visible mold? Basement? Bathroom ventilation?'],
    ['G2', 'seg', 'Did symptoms start or worsen after a move or renovation?', null, YNM],
    ['G3', 't', 'Work environment (old building, chemicals, lab, salon, farm…)'],
    ['G4', 't', 'Air purifier? HVAC filter type? Humidity level?'],
    ['G5', 't', 'Scented products at home (candles, plug-ins, laundry, dryer sheets)'],
    ['G6', 't', 'Pets']
  ] },
  { id: 'H', title: 'Nutrition and lifestyle', q: [
    ['H1', 'ta', 'Typical day of eating (breakfast, lunch, dinner, snacks, drinks)'],
    ['H2', 'seg', 'How often do you eat leftovers or meals prepped days ahead?', null, ['Rarely', 'Sometimes', 'Often', 'Most meals']],
    ['H3', 't', 'Caffeine (coffee / tea / energy drinks): how much per day?'],
    ['H4', 'ta', 'Current diet restrictions, and for how long?'],
    ['H5', 't', 'Water intake? Salt intake?'],
    ['H6', 'ta', 'Sleep: hours, quality, waking at night (especially 1–3 am), trouble falling asleep?'],
    ['H7', 'ta', 'Exercise: what, how often, and does it trigger symptoms?'],
    ['H8', 'slider', 'Usual stress level (0–10)'],
    ['H9', 'ta', 'Major stressors, and what you do to relax']
  ] },
  { id: 'I', title: 'Flexibility and standing (hEDS / POTS screen)', q: [
    ['I1', 'seg', 'Can you bend your thumb back to touch your forearm?', null, YNM],
    ['I2', 'seg', 'Can you bend your little finger back past 90°?', null, YNM],
    ['I3', 'seg', 'Do your elbows or knees bend backward?', null, YNM],
    ['I4', 'seg', 'Can you put your palms flat on the floor with straight knees?', null, YNM],
    ['I5', 'seg', 'Very flexible as a child? Joints click, sprain, sublux or dislocate easily?', null, YNM],
    ['I6', 'seg', 'Easy bruising, soft/stretchy skin, stretch marks, slow wound healing, wide scars?', null, YNM],
    ['I7', 'seg', 'Dizzy, racing heart or near-fainting when standing up or standing still? (Worse in heat, after meals, showering?)', null, YNM],
    ['I8', 'seg', 'Cold or purple hands and feet? Purple feet when standing?', null, YNM],
    ['I_stand', 'stand', 'Optional home stand test']
  ] },
  { id: 'J', title: 'Genetics, doctors and prior tests', q: [
    ['J1', 'ta', 'Any 23andMe / Ancestry DNA raw data available?'],
    ['J_labs', 'note', 'Blood test results go in the Labs tab (bottom bar), one result per line.'],
    ['J2', 'ta', 'Allergy tests done (skin prick, blood IgE)? What did they show?'],
    ['J3', 'ta', 'Doctors seen so far, and what each said or ruled out']
  ] },
  { id: 'K', title: 'Infections and immune', q: [
    ['K1', 'ta', 'Frequent infections? Recent COVID (did symptoms start or worsen after)?'],
    ['K2', 'seg', 'Tick bites?', null, YNM],
    ['K3', 'seg', 'Reactions to red meat hours later (alpha-gal)?', null, YNM],
    ['K4', 'ta', 'Mono / EBV history? Chronic sinus or dental infections?'],
    ['K5', 'ta', 'Autoimmune diagnoses, you or family?']
  ] },
  { id: 'L', title: 'What helps', q: [
    ['L1', 'ta', 'What makes you feel better, even slightly?', 'Cool showers, certain foods, fasting, rest, being outdoors, specific meds'],
    ['L2', 'ta', 'Which antihistamine works best, and at what dose? Do you need more than one?'],
    ['L3', 't', 'How quickly do your flares settle?']
  ] }
];
const STAND = [['ly', 'Lying (after 10 min)'], ['s1', 'Standing 1 min'], ['s3', 'Standing 3 min'], ['s5', 'Standing 5 min'], ['s10', 'Standing 10 min']];

/* ---------- labs ---------- */
const LAB_GROUPS = [
  ['Blood count (CBC with differential)', [['WBC', '10^3/µL'], ['Hemoglobin', 'g/dL'], ['Hematocrit', '%'], ['Platelets', '10^3/µL'], ['MCV', 'fL'], ['Neutrophils', '%'], ['Lymphocytes', '%'], ['Eosinophils', '%'], ['Basophils', '%'], ['Monocytes', '%']]],
  ['Mast cell / histamine', [['Tryptase (serum)', 'ng/mL'], ['DAO activity', 'U/mL'], ['Histamine (plasma)', 'ng/mL'], ['N-methylhistamine (urine)', 'µg/g creat'], ['11β-PGF2α (urine)', 'ng/g creat'], ['Leukotriene E4 (urine)', 'pg/mg creat']]],
  ['Allergy / immune / inflammation', [['Total IgE', 'kU/L'], ['Alpha-gal IgE', 'kU/L'], ['CRP', 'mg/L'], ['hs-CRP', 'mg/L'], ['ESR', 'mm/hr'], ['ANA', ''], ['tTG-IgA (celiac)', 'U/mL'], ['Total IgA', 'mg/dL']]],
  ['Vitamins and minerals', [['Vitamin D, 25-OH', 'ng/mL'], ['Vitamin B12', 'pg/mL'], ['Folate', 'ng/mL'], ['Ferritin', 'ng/mL'], ['Iron', 'µg/dL'], ['Transferrin saturation', '%'], ['Copper', 'µg/dL'], ['Zinc', 'µg/dL'], ['Ceruloplasmin', 'mg/dL'], ['Magnesium', 'mg/dL'], ['Magnesium (RBC)', 'mg/dL'], ['Vitamin B6', 'µg/L'], ['Homocysteine', 'µmol/L']]],
  ['Metabolic panel (CMP)', [['Glucose', 'mg/dL'], ['HbA1c', '%'], ['BUN', 'mg/dL'], ['Creatinine', 'mg/dL'], ['eGFR', 'mL/min/1.73m²'], ['Sodium', 'mmol/L'], ['Potassium', 'mmol/L'], ['Calcium', 'mg/dL'], ['Albumin', 'g/dL'], ['ALT', 'U/L'], ['AST', 'U/L'], ['Alkaline phosphatase', 'U/L'], ['Bilirubin, total', 'mg/dL']]],
  ['Thyroid and hormones', [['TSH', 'mIU/L'], ['Free T4', 'ng/dL'], ['Free T3', 'pg/mL'], ['TPO antibodies', 'IU/mL'], ['Thyroglobulin antibodies', 'IU/mL'], ['Cortisol (AM)', 'µg/dL'], ['Estradiol', 'pg/mL'], ['Progesterone', 'ng/mL']]]
];
const LAB_UNITS = Object.fromEntries(LAB_GROUPS.flatMap(g => g[1]));
function labFlag(l) {
  const v = parseFloat(l.value), lo = parseFloat(l.low), hi = parseFloat(l.high);
  if (isNaN(v) || (isNaN(lo) && isNaN(hi))) return '';
  if (!isNaN(lo) && v < lo) return 'L';
  if (!isNaN(hi) && v > hi) return 'H';
  return 'ok';
}

/* ---------- state ---------- */
let tab = 'today';
let cur = today();
let histRange = 30;
let mealLeft = false;
const openSecs = new Set();
const view = $('#view');

const V = () => db.diary[cur] || { meals: [], meds: [], sym: {} };
function E() {
  if (!db.diary[cur]) db.diary[cur] = { meals: [], meds: [], sym: {}, created: new Date().toISOString() };
  return db.diary[cur];
}
function cycleDay(date) {
  const s = db.settings.periodStarts.filter(x => x <= date).sort();
  if (!s.length) return null;
  const d = daysBetween(s[s.length - 1], date) + 1;
  return d <= 60 ? d : null;
}
function medList() {
  const names = db.settings.medList.concat(db.intakeMeds.map(m => (m.item || '').trim()).filter(Boolean));
  return [...new Set(names)];
}
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/* ---------- widgets ---------- */
function slider(root, key, val, min = 0, max = 10, step = 1, label = '') {
  const unset = val == null || val === '';
  return `<div class="slider"><input type="range" class="${unset ? 'unset' : ''}" min="${min}" max="${max}" step="${step}" value="${unset ? Math.round((min + max) / 2) : val}" data-r="${root}" data-k="${esc(key)}" aria-label="${esc(label)}"><output class="${unset ? 'unset' : ''}">${unset ? '–' : val}</output></div>`;
}
function seg(root, key, val, opts, labels) {
  return `<div class="seg" role="group">${opts.map((o, i) => `<button type="button" data-act="seg" data-r="${root}" data-k="${esc(key)}" data-v="${esc(o)}" class="${String(val) === String(o) ? 'on' : ''}">${esc(labels ? labels[i] : o)}</button>`).join('')}</div>`;
}
const field = (label, inner, hint) => `<label class="f">${label}</label>${hint ? `<div class="hint">${esc(hint)}</div>` : ''}${inner}`;
const txt = (root, key, val, ph = '', extra = '') => `<input type="text" data-r="${root}" data-k="${esc(key)}" value="${esc(val)}" placeholder="${esc(ph)}" ${extra}>`;
const area = (root, key, val, ph = '') => `<textarea data-r="${root}" data-k="${esc(key)}" placeholder="${esc(ph)}">${esc(val)}</textarea>`;

/* ---------- binding ---------- */
function rootObj(r) {
  if (r === 'd') return E();
  if (r === 'sym') return E().sym;
  if (r === 'i') return db.intake;
  return null;
}
function setVal(r, key, v) {
  if (r === 'm') {
    const [idx, f] = key.split('.');
    const m = db.intakeMeds[+idx]; if (!m) return;
    if (isEmpty(v)) delete m[f]; else m[f] = v;
    save(); return;
  }
  const o = rootObj(r); if (!o) return;
  if (r === 'sym') o[key] = isEmpty(v) ? null : v;
  else if (isEmpty(v)) delete o[key]; else o[key] = v;
  if (r === 'd' || r === 'sym') E().updated = new Date().toISOString();
  if (r === 'i') db.intake._updated = new Date().toISOString();
  save();
}
function onInput(e) {
  const t = e.target; const r = t.dataset.r, k = t.dataset.k;
  if (!r || !k) return;
  let v = t.type === 'checkbox' ? t.checked : t.value;
  if (t.type === 'range' || t.type === 'number') v = v === '' ? '' : Number(v);
  if (t.type === 'range') { t.classList.remove('unset'); const o = t.nextElementSibling; o.textContent = v; o.classList.remove('unset'); }
  setVal(r, k, v);
  if (r === 'i' && k.startsWith('I_stand')) updateStand();
  if (r === 'd' && k === 'cycle') { /* nothing */ }
}
view.addEventListener('input', onInput);
view.addEventListener('click', e => {
  const t = e.target;
  if (t.type === 'range' && t.dataset.k) { onInput({ target: t }); return; }
  const b = t.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act; const fn = ACTIONS[act];
  if (fn) fn(b, e);
});
document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]'); if (!b) return;
  go(b.dataset.tab);
});
function go(t) {
  writeNow(); tab = t;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === t));
  render(); scrollTo(0, 0);
}

const ACTIONS = {
  seg(b) {
    const on = b.classList.contains('on');
    b.parentElement.querySelectorAll('button').forEach(x => x.classList.remove('on'));
    if (!on) b.classList.add('on');
    setVal(b.dataset.r, b.dataset.k, on ? '' : b.dataset.v);
  },
  day(b) { cur = b.dataset.v === 'today' ? today() : addDays(cur, +b.dataset.v); render(); },
  sym(b) {
    const k = b.dataset.v; const s = E().sym;
    if (k in s) delete s[k]; else s[k] = null;
    E().updated = new Date().toISOString(); save(); render();
  },
  addSym() {
    const inp = $('#newSym'); const label = inp.value.trim(); if (!label) return;
    const k = 'c_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30);
    if (!allSyms().some(s => s[0] === k)) db.settings.customSymptoms.push({ k, label });
    E().sym[k] = null; E().updated = new Date().toISOString(); save(); render();
  },
  leftToggle(b) { mealLeft = !mealLeft; b.classList.toggle('on', mealLeft); },
  addMeal() {
    const what = $('#mealW').value.trim(); if (!what) { $('#mealW').focus(); return; }
    const meal = { id: uid(), t: $('#mealT').value || nowHM(), what, left: mealLeft };
    E().meals.push(meal);
    E().meals.sort((a, b) => (a.t || '').localeCompare(b.t || ''));
    mealLeft = false; E().updated = new Date().toISOString(); save(); render();
    pushSchedule(mealRems(cur, meal), []); localSchedule();
    if (push && mealRems(cur, meal).length) toast('Check-in reminders set for 30 min and 1 hr');
  },
  delMeal(b) {
    const [m] = E().meals.splice(+b.dataset.v, 1);
    E().updated = new Date().toISOString(); save(); render();
    if (m && m.id) { pushSchedule([], CI_OFFS.map(o => `m:${m.id}:${o}`)); localSchedule(); }
  },
  ci(b) { const f = findMeal(b.dataset.id); if (f) ciSheet(f[0], f[1], +b.dataset.o); },
  pushOn() { enablePush(); }, pushOff() { disablePush(); },
  pushTest(b) { testPush(+b.dataset.v || 0); },
  medChip(b) {
    E().meds.push({ t: cur === today() ? nowHM() : '', name: b.dataset.v });
    E().meds.sort((a, b) => (a.t || '').localeCompare(b.t || ''));
    E().updated = new Date().toISOString(); save(); render(); toast('Added ' + b.dataset.v);
  },
  addMed() {
    const name = $('#medN').value.trim(); if (!name) { $('#medN').focus(); return; }
    if (!medList().includes(name)) db.settings.medList.push(name);
    E().meds.push({ t: $('#medT').value || '', name, dose: $('#medD').value.trim() || undefined });
    E().meds.sort((a, b) => (a.t || '').localeCompare(b.t || ''));
    E().updated = new Date().toISOString(); save(); render();
  },
  delMed(b) { E().meds.splice(+b.dataset.v, 1); E().updated = new Date().toISOString(); save(); render(); },
  forgetMed(b) { db.settings.medList = db.settings.medList.filter(m => m !== b.dataset.v); save(); render(); },
  period() {
    const ps = db.settings.periodStarts;
    const i = ps.indexOf(cur);
    if (i >= 0) ps.splice(i, 1); else ps.push(cur);
    if (i < 0 && db.diary[cur]) delete db.diary[cur].cycle;
    save(); render();
  },
  hideInstall() { db.settings.hideInstall = true; save(); render(); },
  range(b) { histRange = +b.dataset.v; render(); },
  open(b) { cur = b.dataset.v; go('today'); },
  sec(b, e) { /* handled by toggle event */ },
  addIMed() { db.intakeMeds.push({}); save(); render(); },
  delIMed(b) { if (confirm('Remove this row?')) { db.intakeMeds.splice(+b.dataset.v, 1); save(); render(); } },
  lab(b) { labSheet(b.dataset.id ? db.labs.find(l => l.id === b.dataset.id) : { test: b.dataset.test || '', units: LAB_UNITS[b.dataset.test] || '' }); },
  exportJSON, exportCSV, exportLabsCSV, exportMD,
  importMerge() { pickFile('merge'); }, importReplace() { pickFile('replace'); },
  wipe() {
    if (!confirm('Delete ALL diary, intake and lab data from this phone? This cannot be undone.')) return;
    if (!confirm('Really delete everything? Make sure you have a backup file first.')) return;
    db = blank(); writeNow(); render(); toast('All data deleted');
  },
  persist() { askPersist(true); }
};
view.addEventListener('toggle', e => {
  const d = e.target; if (!d.matches || !d.matches('details.sec')) return;
  if (d.open) openSecs.add(d.dataset.id); else openSecs.delete(d.dataset.id);
}, true);

/* ---------- views ---------- */
function render() {
  const titles = { today: cur === today() ? 'Today' : fmtDate(cur), history: 'History & trends', intake: 'Intake questionnaire', labs: 'Blood tests', data: 'Backup & settings' };
  $('#title').textContent = titles[tab];
  view.innerHTML = ({ today: viewToday, history: viewHistory, intake: viewIntake, labs: viewLabs, data: viewData })[tab]();
  if (tab === 'intake') updateStand();
}

function banners() {
  let h = '';
  if (!isStandalone() && !db.settings.hideInstall) {
    h += `<div class="warnbox"><b>Install this app first.</b> iPhone: open in Safari, tap Share, then <i>Add to Home Screen</i>. Android: Chrome menu ⋮, then <i>Install app</i>. Then use it from the home screen icon (on iPhone, the browser and the home screen app keep separate data).
      <div style="margin-top:6px"><button class="btn small ghost" data-act="hideInstall">Hide this</button></div></div>`;
  }
  const days = Object.keys(db.diary).length;
  const lb = db.settings.lastBackup;
  if (days >= 3 && (!lb || daysBetween(lb.slice(0, 10), today()) >= 7)) {
    h += `<div class="warnbox">It's been ${lb ? daysBetween(lb.slice(0, 10), today()) + ' days' : 'a while'} since your last backup. <a href="#" onclick="go('data');return false">Save a backup</a> so nothing is lost if the phone is lost or reset.</div>`;
  }
  return h;
}

function viewToday() {
  const e = V();
  const auto = cycleDay(cur);
  const isPeriod = db.settings.periodStarts.includes(cur);
  const on = Object.keys(e.sym || {});
  const danger = on.some(k => DANGER.includes(k));
  const recentFoods = [...new Set(Object.values(db.diary).flatMap(d => (d.meals || []).map(m => m.what)))].slice(-80);
  const meds = medList();
  const due = cur === today() ? dueCheckins() : [];
  return banners() + (due.length ? `<div class="warnbox" style="border-color:var(--accent)"><b>After-meal check-in due</b>
    <div class="chips" style="margin-top:8px">${due.map(x => `<button class="btn small" data-act="ci" data-id="${esc(x.m.id)}" data-o="${x.off}">${ciLabel(x.off)} after ${esc(x.m.what)}</button>`).join('')}</div></div>` : '') + `
  <div class="datebar">
    <button class="btn ghost small" data-act="day" data-v="-1" aria-label="Previous day">‹</button>
    <input type="date" id="dateSel" value="${cur}" max="${today()}">
    <button class="btn ghost small" data-act="day" data-v="1" aria-label="Next day" ${cur >= today() ? 'disabled' : ''}>›</button>
  </div>
  ${cur !== today() ? `<button class="btn ghost block" data-act="day" data-v="today" style="margin:-4px 0 12px">Back to today</button>` : ''}

  <section class="card">
    <h2>Overall, how bad was today?</h2>
    <div class="hint">0 = felt great · 10 = worst it gets</div>
    ${slider('d', 'overall', e.overall, 0, 10, 1, 'Overall')}
  </section>

  <section class="card">
    <h2>Symptoms</h2>
    <div class="hint">Tap the ones you had, then slide how bad (0–10).</div>
    <div class="chips">${allSyms().map(([k, l]) => `<button class="chip ${k in (e.sym || {}) ? 'on' : ''}" data-act="sym" data-v="${esc(k)}">${esc(l)}</button>`).join('')}</div>
    <div class="row" style="margin-top:10px"><input type="text" id="newSym" placeholder="Other symptom…"><button class="btn small ghost shrink" data-act="addSym">Add</button></div>
    ${on.length ? `<div style="margin-top:10px">${on.map(k => `<div class="sym"><div class="name"><span>${esc(symLabel(k))}</span></div>${slider('sym', k, e.sym[k], 0, 10, 1, symLabel(k))}</div>`).join('')}</div>` : ''}
    ${danger ? `<div class="warnbox" style="margin-top:10px;border-color:var(--bad)"><b>Throat tightness, trouble breathing or swelling of the lips/tongue can be anaphylaxis.</b> Use epinephrine if prescribed and call 911.</div>` : ''}
    ${on.length ? field('Time of worst flare (optional)', `<input type="time" data-r="d" data-k="flareTime" value="${esc(e.flareTime)}">`) : ''}
  </section>

  <section class="card">
    <h2>Food & drink</h2>
    ${(e.meals || []).map((m, i) => `<div class="item"><div class="grow"><div>${esc(m.what)}${m.left ? ' <span class="badge b-mid">leftover</span>' : ''}</div><div class="meta">${esc(m.t)}</div>
      <div class="chips" style="margin-top:6px">${CI_OFFS.map(o => { const c = m['c' + o]; return `<button class="chip mini ${c ? 'on' : ''}" data-act="ci" data-id="${esc(m.id)}" data-o="${o}">${ciLabel(o)} after: ${c ? (c.none ? 'fine' : c.s == null ? '✓' : c.s + '/10') : '–'}</button>`; }).join('')}</div></div>
      <button class="x" data-act="delMeal" data-v="${i}" aria-label="Remove">×</button></div>`).join('') || '<div class="hint">Nothing logged yet.</div>'}
    <div class="row" style="margin-top:8px"><input type="time" id="mealT" class="shrink" style="width:7.2em" value="${cur === today() ? nowHM() : ''}"><input type="text" id="mealW" list="foods" placeholder="What did you eat / drink?"></div>
    <datalist id="foods">${recentFoods.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
    <div class="row" style="margin-top:8px"><button class="chip shrink" data-act="leftToggle">Leftover / not fresh</button><button class="btn" data-act="addMeal">Add</button></div>
    ${!push ? `<div class="hint" style="margin-top:10px">Want a phone reminder 30 min and 1 hr after eating? <a href="#" onclick="go('data');return false">Turn on meal reminders</a>.</div>` : ''}
  </section>

  <section class="card">
    <h2>Meds & supplements taken</h2>
    ${(e.meds || []).map((m, i) => `<div class="item"><div class="grow"><div>${esc(m.name)}${m.dose ? ' · ' + esc(m.dose) : ''}</div><div class="meta">${esc(m.t)}</div></div><button class="x" data-act="delMed" data-v="${i}" aria-label="Remove">×</button></div>`).join('') || '<div class="hint">Nothing logged yet.</div>'}
    ${meds.length ? `<div class="hint" style="margin-top:10px">Tap to log one now:</div><div class="chips">${meds.map(m => `<button class="chip" data-act="medChip" data-v="${esc(m)}">+ ${esc(m)}</button>`).join('')}</div>` : ''}
    <div class="row" style="margin-top:10px"><input type="time" id="medT" class="shrink" style="width:7.2em" value="${cur === today() ? nowHM() : ''}"><input type="text" id="medN" placeholder="New med / supplement"></div>
    <div class="row" style="margin-top:8px"><input type="text" id="medD" placeholder="Dose (optional)"><button class="btn shrink" data-act="addMed">Add</button></div>
    ${db.settings.medList.length ? `<details style="margin-top:8px"><summary class="small">Edit quick list</summary>${db.settings.medList.map(m => `<div class="item"><div class="grow">${esc(m)}</div><button class="x" data-act="forgetMed" data-v="${esc(m)}">×</button></div>`).join('')}</details>` : ''}
  </section>

  <section class="card">
    <h2>Sleep, stress & body</h2>
    ${field('Sleep last night (hours)', slider('d', 'sleep', e.sleep, 0, 12, 0.5, 'Sleep hours'))}
    ${field('Sleep quality', seg('d', 'sleepQ', e.sleepQ, ['Poor', 'OK', 'Good']))}
    ${field('Woke between 1 and 3 am?', seg('d', 'woke13', e.woke13, ['Yes', 'No']))}
    ${field('Stress today (0–10)', slider('d', 'stress', e.stress, 0, 10, 1, 'Stress'))}
    ${field('Exercise', seg('d', 'exType', e.exType, ['None', 'Walk', 'Yoga', 'Strength', 'Cardio', 'Other']))}
    <div class="row" style="margin-top:8px"><input type="number" inputmode="numeric" data-r="d" data-k="exMin" value="${esc(e.exMin)}" placeholder="Minutes"><div>${seg('d', 'exReact', e.exReact, ['Yes', 'No'], ['Symptoms after', 'Felt fine'])}</div></div>
    ${field('Bowel movement (Bristol 1–7)', seg('d', 'bristol', e.bristol, ['1', '2', '3', '4', '5', '6', '7']), '1 = hard lumps · 4 = smooth & soft · 7 = watery')}
    ${field('Cycle day', `<div class="row"><input type="number" inputmode="numeric" data-r="d" data-k="cycle" value="${esc(e.cycle)}" placeholder="${auto ? 'Day ' + auto + ' (auto)' : 'Day #'}"><button class="chip shrink ${isPeriod ? 'on' : ''}" data-act="period">${isPeriod ? '✓ Period started' : 'Period started today'}</button></div>`)}
  </section>

  <section class="card">
    <h2>Notes</h2>
    ${field('Suspected trigger', txt('d', 'trigger', e.trigger, 'e.g. leftover chili, hot shower, perfume at work'))}
    ${field('Anything else', area('d', 'notes', e.notes, 'Weather, travel, illness, mood, what helped…'))}
  </section>`;
}
view.addEventListener('change', e => {
  if (e.target.id === 'dateSel' && e.target.value) { cur = e.target.value > today() ? today() : e.target.value; render(); }
});

/* ---------- after-meal check-ins ---------- */
const SERVER = 'https://symptom-diary-reminders.hyperpyre-portal.workers.dev';
const PUSH_KEY = 'symptomDiary.push';   // kept out of backups: it belongs to this phone only
const CI_OFFS = [30, 60];
const ciLabel = o => o === 30 ? '30 min' : '1 hr';
let push = null;
try { push = JSON.parse(localStorage.getItem(PUSH_KEY)); } catch (e) { push = null; }
function savePush(p) { push = p; if (p) localStorage.setItem(PUSH_KEY, JSON.stringify(p)); else localStorage.removeItem(PUSH_KEY); }
function mealDue(date, m, off) {
  if (!m.t || !/^\d{1,2}:\d{2}$/.test(m.t)) return null;
  const [h, mi] = m.t.split(':').map(Number); const d = parseYMD(date); d.setHours(h, mi + off, 0, 0); return d.getTime();
}
function findMeal(id) {
  for (const [d, e] of Object.entries(db.diary)) { const m = (e.meals || []).find(x => x.id === id); if (m) return [d, m]; }
  return null;
}
function dueCheckins() {
  const now = Date.now(), out = [];
  for (const d of [addDays(today(), -1), today()]) for (const m of ((db.diary[d] || {}).meals || [])) for (const off of CI_OFFS) {
    if (m['c' + off]) continue;
    const at = mealDue(d, m, off);
    if (at != null && at <= now && now - at < 4 * 36e5) out.push({ d, m, off, at });
  }
  return out.sort((a, b) => a.at - b.at);
}
function mealRems(date, m) {
  return CI_OFFS.filter(o => !m['c' + o]).map(o => ({ r: `m:${m.id}:${o}`, at: mealDue(date, m, o) })).filter(x => x.at && x.at > Date.now() - 6e4);
}
// The service worker writes the notification text from these labels, so food names never leave the phone.
async function writeLabels() {
  if (!('caches' in window)) return;
  const labels = {};
  for (const d of [addDays(today(), -1), today()]) for (const m of ((db.diary[d] || {}).meals || [])) labels[m.id] = m.what;
  try { const c = await caches.open('sd-meta'); await c.put(new URL('__labels', location.href).href, new Response(JSON.stringify(labels), { headers: { 'Content-Type': 'application/json' } })); } catch (e) { /* ignore */ }
}
async function api(path, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(SERVER + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    let d = {}; try { d = await r.json(); } catch (e) { /* empty */ }
    return { s: r.status, d };
  } finally { clearTimeout(t); }
}
async function pushSchedule(add, del) {
  await writeLabels();
  if (!push || (!add.length && !del.length)) return;
  try {
    const r = await api('/schedule', { id: push.id, token: push.token, add, del });
    if (r.s === 401) { savePush(null); toast('Meal reminders were reset. Turn them on again in Backup.'); }
  } catch (e) { /* offline: the in-app check-in still shows when due */ }
}
// Without push, remind while the app is still open (best effort).
let localTimers = [];
function localSchedule() {
  localTimers.forEach(clearTimeout); localTimers = [];
  if (push || !('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
  const now = Date.now();
  for (const m of ((db.diary[today()] || {}).meals || [])) for (const o of CI_OFFS) {
    if (m['c' + o]) continue;
    const at = mealDue(today(), m, o);
    if (at && at > now && at - now < 3 * 36e5) localTimers.push(setTimeout(async () => {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification('Meal check-in', { body: `${ciLabel(o)} since ${m.what}. How do you feel?`, tag: `m:${m.id}:${o}`, data: { r: `m:${m.id}:${o}` }, icon: 'icons/icon-192.png' });
    }, at - now));
  }
}
const b64uDec = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); const b = atob(t + '==='.slice((t.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    toast(/iPhone|iPad|iPod/.test(navigator.userAgent) ? 'Add the app to your home screen first, and open it from there' : "This browser can't show reminders");
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast(perm === 'denied' ? 'Notifications are blocked for this app in phone settings' : 'Reminders need notifications allowed'); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await fetch(SERVER + '/key').then(r => r.json());
    let sub = await reg.pushManager.getSubscription();
    if (sub) { try { await sub.unsubscribe(); } catch (e) { /* ignore */ } }
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uDec(key) });
    const r = await api('/subscribe', { sub: sub.toJSON() });
    if (r.s !== 200 || !r.d.id) throw new Error(r.d.error || 'sign-up ' + r.s);
    savePush({ id: r.d.id, token: r.d.token, key });
    const add = ((db.diary[today()] || {}).meals || []).flatMap(m => mealRems(today(), m));
    await pushSchedule(add, []);
    localSchedule();
    toast('Meal reminders are on');
  } catch (e) { console.error(e); toast("Couldn't turn on reminders. Check the connection and try again."); }
  render();
}
async function disablePush() {
  if (push) { try { await api('/unsubscribe', { id: push.id, token: push.token }); } catch (e) { /* offline: the server forgets it after 60 days */ } }
  try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch (e) { /* ignore */ }
  savePush(null); render(); toast('Meal reminders are off');
}
async function testPush(min) {
  if (!push) return;
  let r = null;
  try { r = await api('/test', min ? { id: push.id, token: push.token, in: min } : { id: push.id, token: push.token }); } catch (e) { r = null; }
  if (!r) toast('No connection');
  else if (r.s === 401) { savePush(null); render(); toast('Reminders were reset. Turn them on again.'); }
  else if (r.s !== 200) toast(r.d.error || 'Test failed');
  else if (min) toast(`Test reminder in ${min} min. Lock the phone now.`);
  else if (r.d.ok) toast('Test sent');
  // The push service turned it down. 404 or 410 means this phone's push address has expired; the server has already forgotten it.
  else if (r.d.status === 404 || r.d.status === 410) { savePush(null); render(); toast("This phone's reminder sign-up expired. Turn reminders on again."); }
  else toast(r.d.status ? `Test failed: the push service answered ${r.d.status}` : "Test failed: the push service didn't answer");
}
function ciSheet(date, m, off) {
  const c = m['c' + off] || {};
  const picked = new Set(c.sym || []);
  const mdl = document.createElement('div'); mdl.className = 'modal';
  mdl.innerHTML = `<div class="sheet" role="dialog" aria-label="After-meal check-in">
    <h2 style="margin-top:0">${ciLabel(off)} after ${esc(m.what)}</h2>
    <div class="hint">Ate at ${esc(m.t)}${date !== today() ? ' on ' + fmtDate(date) : ''}. How do you feel right now?</div>
    <label class="f">How bad (0 = fine, 10 = worst)</label>
    <div class="slider"><input type="range" id="cis" min="0" max="10" step="1" value="${c.s ?? 0}" class="${c.s == null ? 'unset' : ''}"><output id="ciso" class="${c.s == null ? 'unset' : ''}">${c.s ?? '–'}</output></div>
    <label class="f">Any of these?</label>
    <div class="chips" id="cisy">${allSyms().map(([k, l]) => `<button type="button" class="chip ${picked.has(k) ? 'on' : ''}" data-k="${esc(k)}">${esc(l)}</button>`).join('')}</div>
    <label class="f">Note</label><input type="text" id="cin" value="${esc(c.note)}" placeholder="e.g. flushing started at 12:40">
    <div class="row" style="margin-top:14px"><button class="btn ghost" id="cinone">No reaction</button><button class="btn" id="cisave">Save</button></div>
    <button class="btn ghost block" id="cicancel">Cancel</button>
  </div>`;
  document.body.appendChild(mdl);
  let touched = c.s != null;
  const close = () => mdl.remove();
  mdl.addEventListener('click', e => { if (e.target === mdl) close(); });
  const rg = $('#cis', mdl), out = $('#ciso', mdl);
  const mark = () => { touched = true; rg.classList.remove('unset'); out.classList.remove('unset'); out.textContent = rg.value; };
  rg.addEventListener('input', mark); rg.addEventListener('click', mark);
  $('#cisy', mdl).addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; b.classList.toggle('on'); picked[b.classList.contains('on') ? 'add' : 'delete'](b.dataset.k); });
  const store = rec => {
    m['c' + off] = Object.assign(rec, { at: new Date().toISOString() });
    if (db.diary[date]) db.diary[date].updated = new Date().toISOString();
    writeNow(); close(); render(); toast('Check-in saved');
    pushSchedule([], [`m:${m.id}:${off}`]); localSchedule();
  };
  $('#cinone', mdl).onclick = () => store({ s: 0, sym: [], none: true, note: $('#cin', mdl).value.trim() || undefined });
  $('#cisave', mdl).onclick = () => store({ s: touched ? +rg.value : null, sym: [...picked], note: $('#cin', mdl).value.trim() || undefined });
  $('#cicancel', mdl).onclick = close;
}
function foodCard(days) {
  const by = {};
  for (const d of days) for (const m of ((db.diary[d] || {}).meals || [])) {
    const cs = CI_OFFS.map(o => m['c' + o]).filter(Boolean);
    if (!cs.length) continue;
    const k = m.what.trim().toLowerCase();
    const f = by[k] = by[k] || { name: m.what, n: 0, worst: [], react: 0 };
    f.n++;
    const w = Math.max(...cs.map(c => c.s || 0));
    f.worst.push(w);
    if (cs.some(c => !c.none && ((c.s || 0) >= 3 || (c.sym || []).length))) f.react++;
  }
  const list = Object.values(by).sort((a, b) => avg(b.worst) - avg(a.worst)).slice(0, 12);
  if (!list.length) return '';
  return `<section class="card"><h2>Foods and after-meal check-ins</h2>${list.map(f => `<div class="item"><div class="grow">${esc(f.name)}<div class="meta">eaten ${f.n}× · reaction ${f.react}×</div></div><span class="badge ${avg(f.worst) <= 2 ? 'b-lo' : avg(f.worst) <= 5 ? 'b-mid' : 'b-hi'}">${avg(f.worst).toFixed(1)}</span></div>`).join('')}
    <div class="hint" style="margin-top:6px">Worst score at the 30 min / 1 hr check-ins, averaged. A food that keeps scoring high is worth testing on its own.</div></section>`;
}
function openCheckin(r) {
  const m = /^m:([A-Za-z0-9_-]+):(30|60)$/.exec(r || '');
  if (!m) return;
  const f = findMeal(m[1]); if (!f) return;
  cur = f[0]; go('today'); ciSheet(f[0], f[1], +m[2]);
}

/* ---------- history ---------- */
function rangeDays() {
  const keys = Object.keys(db.diary).sort();
  let start;
  if (histRange === 0) start = keys[0] || today();
  else start = addDays(today(), -(histRange - 1));
  const out = []; for (let d = start; d <= today(); d = addDays(d, 1)) out.push(d);
  return out;
}
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const num = v => (v == null || v === '' ? null : Number(v));

function chart(days) {
  const W = 340, H = 170, L = 24, R = 8, T = 10, B = 22, max = 12;
  const x = i => L + (days.length <= 1 ? 0 : i * (W - L - R) / (days.length - 1));
  const y = v => T + (H - T - B) * (1 - v / max);
  const series = [
    ['overall', 'var(--bad)', 'Overall (0–10)', ''], ['stress', 'var(--warn)', 'Stress (0–10)', ''], ['sleep', 'var(--accent)', 'Sleep (hours)', '4 3']
  ];
  let g = '';
  [0, 5, 10].forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${v}</text>`; });
  const idx = [0, Math.floor((days.length - 1) / 2), days.length - 1];
  [...new Set(idx)].forEach(i => { g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}">${shortDate(days[i])}</text>`; });
  for (const [k, col, , dash] of series) {
    let p = '', pen = false, dots = '';
    days.forEach((d, i) => {
      const v = num((db.diary[d] || {})[k]);
      if (v == null) { pen = false; return; }
      p += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; pen = true;
      if (days.length <= 45) dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6" fill="${col}"/>`;
    });
    g += `<path d="${p}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>${dots}`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Overall, stress and sleep over time">${g}</svg>
    <div class="legend">${series.map(s => `<span><i style="background:${s[1]}"></i>${s[2]}</span>`).join('')}</div>`;
}

function viewHistory() {
  const days = rangeDays();
  const logged = days.filter(d => db.diary[d]);
  const entries = logged.map(d => db.diary[d]);
  const seg = `<div class="seg" style="margin-bottom:12px">${[[14, '2 wks'], [30, '30 days'], [90, '90 days'], [0, 'All']].map(([v, l]) => `<button data-act="range" data-v="${v}" class="${histRange === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (!logged.length) return seg + `<div class="card"><h2>No entries yet</h2><div class="hint">Fill in the Today tab each evening. Trends show up here after a few days.</div></div>`;

  const overall = entries.map(e => num(e.overall)).filter(v => v != null);
  const counts = {};
  entries.forEach(e => Object.entries(e.sym || {}).forEach(([k, v]) => { (counts[k] = counts[k] || { n: 0, s: [] }).n++; if (v != null) counts[k].s.push(+v); }));
  const top = Object.entries(counts).sort((a, b) => b[1].n - a[1].n).slice(0, 10);

  const groups = [
    ['Ate leftovers', e => (e.meals || []).some(m => m.left), e => (e.meals || []).length > 0 && !(e.meals || []).some(m => m.left)],
    ['Slept under 6.5 h', e => num(e.sleep) != null && e.sleep < 6.5, e => num(e.sleep) != null && e.sleep >= 6.5],
    ['Stress 6 or more', e => num(e.stress) != null && e.stress >= 6, e => num(e.stress) != null && e.stress < 6],
    ['Exercised', e => e.exType && e.exType !== 'None', e => e.exType === 'None'],
    ['Woke 1–3 am', e => e.woke13 === 'Yes', e => e.woke13 === 'No']
  ];
  const pats = groups.map(([label, yes, no]) => {
    const a = entries.filter(e => num(e.overall) != null && yes(e)).map(e => +e.overall);
    const b = entries.filter(e => num(e.overall) != null && no(e)).map(e => +e.overall);
    if (a.length < 3 || b.length < 3) return '';
    return `<div class="item"><div class="grow">${label}</div><div class="small">avg ${avg(a).toFixed(1)} (${a.length} days) vs ${avg(b).toFixed(1)} (${b.length})</div></div>`;
  }).join('');

  const cls = v => v == null ? '' : v <= 3 ? 'b-lo' : v <= 6 ? 'b-mid' : 'b-hi';
  return seg + `
  <section class="card"><h2>Trend</h2>${chart(days)}
    <div class="small" style="margin-top:8px">${logged.length} of ${days.length} days logged${overall.length ? ` · average overall ${avg(overall).toFixed(1)}` : ''}</div></section>
  ${top.length ? `<section class="card"><h2>Most frequent symptoms</h2><div class="bars">${top.map(([k, c]) => `<div class="bar"><span>${esc(symLabel(k))}</span><div class="track"><div class="fill" style="width:${Math.round(100 * c.n / logged.length)}%"></div></div><span class="small">${c.n}d${c.s.length ? ' · ' + avg(c.s).toFixed(1) : ''}</span></div>`).join('')}</div><div class="hint" style="margin-top:6px">Days present · average severity</div></section>` : ''}
  ${foodCard(logged)}
  ${pats ? `<section class="card"><h2>Patterns (overall score)</h2>${pats}<div class="hint" style="margin-top:6px">Clues, not proof. Compare after a few weeks of data.</div></section>` : ''}
  <section class="card list"><h2>Days</h2>${logged.slice().reverse().map(d => { const e = db.diary[d]; const s = Object.keys(e.sym || {}).map(symLabel).join(', ');
      return `<div class="day" data-act="open" data-v="${d}"><div><div>${fmtDate(d)}</div><div class="small">${esc(s || 'no symptoms logged')}</div></div><span class="badge ${cls(num(e.overall))}">${num(e.overall) ?? '–'}</span></div>`; }).join('')}</section>`;
}

/* ---------- intake ---------- */
function answered(sec) {
  let n = 0, t = 0;
  for (const [k, type] of sec.q) {
    if (type === 'note') continue;
    t++;
    if (type === 'symtable') { if (INTAKE_SYMS.some(([s]) => !isEmpty(db.intake['B.' + s + '.sev']) || !isEmpty(db.intake['B.' + s + '.freq']))) n++; }
    else if (type === 'medtable') { if (db.intakeMeds.some(m => m.item)) n++; }
    else if (type === 'stand') { if (STAND.some(([s]) => db.intake['I_stand.' + s + '.hr'])) n++; }
    else if (!isEmpty(db.intake[k])) n++;
  }
  return [n, t];
}
function qHTML([k, type, label, hint, opts]) {
  const v = db.intake[k];
  switch (type) {
    case 't': return field(esc(label), txt('i', k, v), hint);
    case 'ta': return field(esc(label), area('i', k, v), hint);
    case 'seg': return field(esc(label), seg('i', k, v, opts), hint);
    case 'slider': return field(esc(label), slider('i', k, v), hint);
    case 'note': return `<div class="warnbox" style="margin-top:10px">${esc(label)}</div>`;
    case 'symtable': return `<div class="hint">${esc(label)}. Leave blank if you never have it.</div>` + INTAKE_SYMS.map(([s, l]) => `
      <div class="sym"><div class="name"><b>${esc(l)}</b></div>
      ${slider('i', 'B.' + s + '.sev', db.intake['B.' + s + '.sev'], 0, 10, 1, l + ' severity')}
      <div class="row"><select data-r="i" data-k="B.${s}.freq"><option value="">How often?</option>${FREQ.map(f => `<option ${db.intake['B.' + s + '.freq'] === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
      ${txt('i', 'B.' + s + '.note', db.intake['B.' + s + '.note'], 'Notes')}</div></div>`).join('');
    case 'medtable': return `<div class="hint">${esc(label)}</div>` + db.intakeMeds.map((m, i) => `
      <div class="card" style="background:var(--bg)">
        <div class="row">${txt('m', i + '.item', m.item, 'Name, e.g. cetirizine')}<button class="x shrink" data-act="delIMed" data-v="${i}" aria-label="Remove">×</button></div>
        <div class="row" style="margin-top:6px">${txt('m', i + '.dose', m.dose, 'Dose')}${txt('m', i + '.times', m.times, 'Times/day')}</div>
        <div class="row" style="margin-top:6px">${txt('m', i + '.since', m.since, 'Since when')}</div>
        ${field('Does it help?', seg('m', i + '.helps', m.helps, ['Yes', 'Some', 'No', 'Not sure']))}
      </div>`).join('') + `<button class="btn ghost block" data-act="addIMed">+ Add medication or supplement</button>`;
    case 'stand': return `<h3>${esc(label)}</h3><div class="hint">Lie down 10 minutes, then record heart rate and blood pressure. Stand still for 10 minutes and record at 1, 3, 5 and 10 minutes. A rise of 30+ bpm without a drop in blood pressure suggests POTS (confirm with a doctor). Have someone with you and sit down if you feel faint.</div>` +
      STAND.map(([s, l]) => `<div class="row" style="margin-top:6px"><span class="small" style="flex:0 0 38%">${l}</span><input type="number" inputmode="numeric" data-r="i" data-k="I_stand.${s}.hr" value="${esc(db.intake['I_stand.' + s + '.hr'])}" placeholder="HR bpm"><input type="text" data-r="i" data-k="I_stand.${s}.bp" value="${esc(db.intake['I_stand.' + s + '.bp'])}" placeholder="BP 120/80"></div>`).join('') +
      `<div id="standOut" class="small" style="margin-top:8px"></div>`;
  }
  return '';
}
function standRise() {
  const ly = +db.intake['I_stand.ly.hr'];
  const st = ['s1', 's3', 's5', 's10'].map(s => +db.intake['I_stand.' + s + '.hr']).filter(Boolean);
  return ly && st.length ? Math.max(...st) - ly : null;
}
function updateStand() {
  const o = $('#standOut'); if (!o) return;
  const r = standRise();
  o.textContent = r == null ? '' : `Heart rate rise on standing: ${r} bpm${r >= 30 ? ' (30 or more: worth showing a doctor)' : ''}`;
}
function viewIntake() {
  const [n, t] = INTAKE.reduce(([a, b], s) => { const [x, y] = answered(s); return [a + x, b + y]; }, [0, 0]);
  return `<div class="card"><h2>About you</h2><div class="hint">Fill in what you can, over a few sittings; "don't know" is a useful answer too. Answers save as you type and stay on this phone. ${n} of ${t} questions answered.</div></div>` +
    INTAKE.map(sec => { const [a, b] = answered(sec);
      return `<details class="sec" data-id="${sec.id}" ${openSecs.has(sec.id) ? 'open' : ''}><summary><span>${sec.id}. ${esc(sec.title)}</span><span class="prog">${a}/${b}</span></summary><div class="body">${sec.q.map(qHTML).join('')}</div></details>`; }).join('') +
    `<button class="btn ghost block" onclick="go('data')">Send answers (Backup tab → Intake summary)</button>`;
}

/* ---------- labs ---------- */
function viewLabs() {
  const byTest = {};
  db.labs.forEach(l => (byTest[l.test] = byTest[l.test] || []).push(l));
  const tests = Object.keys(byTest).sort((a, b) => a.localeCompare(b));
  const have = new Set(tests);
  return `
  <div class="card"><h2>Your results</h2><div class="hint">Copy each value, its units and the reference range exactly as printed on the report; ranges differ between labs. Add every date you have so trends show.</div>
    ${tests.length ? tests.map(t => `<h3>${esc(t)}</h3>` + byTest[t].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(l => { const f = labFlag(l);
      return `<div class="item" data-act="lab" data-id="${l.id}" style="cursor:pointer"><div class="grow"><div><b>${esc(l.value)}</b> ${esc(l.units)} ${f === 'H' ? '<span class="flag-H">High</span>' : f === 'L' ? '<span class="flag-L">Low</span>' : f === 'ok' ? '<span class="flag-ok">in range</span>' : ''}</div>
        <div class="meta">${l.date ? fmtDate(l.date) : 'no date'}${l.low || l.high ? ` · range ${esc(l.low || '')}–${esc(l.high || '')}` : l.rangeText ? ' · range ' + esc(l.rangeText) : ''}${l.notes ? ' · ' + esc(l.notes) : ''}</div></div><span class="small">Edit</span></div>`; }).join('')).join('')
      : '<div class="hint">No results yet.</div>'}
    <button class="btn block" data-act="lab">+ Add a result</button></div>
  <div class="card"><h2>Tests worth looking for</h2><div class="hint">Tap a test you've had to add its result. If you haven't had these, the doctor list in the research notes explains which to ask for.</div>
    ${LAB_GROUPS.map(([g, list]) => `<h3>${esc(g)}</h3><div class="chips">${list.map(([t]) => `<button class="chip ${have.has(t) ? 'on' : ''}" data-act="lab" data-test="${esc(t)}">${esc(t)}</button>`).join('')}</div>`).join('')}
  </div>`;
}
function labSheet(l) {
  const all = [...new Set(LAB_GROUPS.flatMap(g => g[1].map(x => x[0])).concat(db.labs.map(x => x.test)))];
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet" role="dialog" aria-label="Lab result">
    <h2 style="margin-top:0">${l.id ? 'Edit result' : 'Add result'}</h2>
    <label class="f">Test</label><input type="text" id="lt" list="labnames" value="${esc(l.test)}" placeholder="e.g. Ferritin">
    <datalist id="labnames">${all.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <div class="row"><div><label class="f">Value</label><input type="text" inputmode="decimal" id="lv" value="${esc(l.value)}"></div><div><label class="f">Units</label><input type="text" id="lu" value="${esc(l.units)}"></div></div>
    <label class="f">Date of blood draw</label><input type="date" id="ld" value="${esc(l.date || '')}" max="${today()}">
    <label class="f">Reference range (from the report)</label>
    <div class="row"><input type="text" inputmode="decimal" id="llo" value="${esc(l.low)}" placeholder="Low"><input type="text" inputmode="decimal" id="lhi" value="${esc(l.high)}" placeholder="High"></div>
    <input type="text" id="lrt" value="${esc(l.rangeText)}" placeholder="…or as written, e.g. '<11.4' or 'Negative'" style="margin-top:6px">
    <label class="f">Notes</label><input type="text" id="ln" value="${esc(l.notes)}" placeholder="Lab name, fasting, on meds at the time…">
    <div class="row" style="margin-top:14px">${l.id ? '<button class="btn danger shrink" id="ldel">Delete</button>' : ''}<button class="btn ghost" id="lcancel">Cancel</button><button class="btn" id="lsave">Save</button></div>
  </div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m) close(); });
  $('#lt', m).addEventListener('change', () => { const u = LAB_UNITS[$('#lt', m).value]; if (u && !$('#lu', m).value) $('#lu', m).value = u; });
  $('#lcancel', m).onclick = close;
  if (l.id) $('#ldel', m).onclick = () => { if (confirm('Delete this result?')) { db.labs = db.labs.filter(x => x.id !== l.id); save(); close(); render(); } };
  $('#lsave', m).onclick = () => {
    const rec = { id: l.id || uid(), test: $('#lt', m).value.trim(), value: $('#lv', m).value.trim(), units: $('#lu', m).value.trim(), date: $('#ld', m).value,
      low: $('#llo', m).value.trim(), high: $('#lhi', m).value.trim(), rangeText: $('#lrt', m).value.trim(), notes: $('#ln', m).value.trim(), updated: new Date().toISOString() };
    if (!rec.test || !rec.value) { toast('Test name and value are needed'); return; }
    const i = db.labs.findIndex(x => x.id === rec.id);
    if (i >= 0) db.labs[i] = rec; else db.labs.push(rec);
    save(); close(); render(); toast('Saved');
  };
  if (!l.test) setTimeout(() => $('#lt', m).focus(), 50); else if (!l.value) setTimeout(() => $('#lv', m).focus(), 50);
}

/* ---------- backup / export ---------- */
let persistState = '';
async function askPersist(explicit) {
  try {
    if (!navigator.storage || !navigator.storage.persist) { persistState = 'unsupported'; return; }
    let p = await navigator.storage.persisted();
    if (!p) p = await navigator.storage.persist();
    persistState = p ? 'yes' : 'no';
    if (explicit) toast(p ? 'Storage is protected' : 'The browser did not allow it; keep making backups');
    if (tab === 'data') render();
  } catch (e) { persistState = 'unsupported'; }
}
function viewData() {
  const days = Object.keys(db.diary).length;
  const [n, t] = INTAKE.reduce(([a, b], s) => { const [x, y] = answered(s); return [a + x, b + y]; }, [0, 0]);
  const lb = db.settings.lastBackup;
  return banners() + `
  <section class="card"><h2>What's on this phone</h2>
    <div class="item"><div class="grow">Diary days</div><b>${days}</b></div>
    <div class="item"><div class="grow">Intake questions answered</div><b>${n} / ${t}</b></div>
    <div class="item"><div class="grow">Lab results</div><b>${db.labs.length}</b></div>
    <div class="item"><div class="grow">Last backup</div><b>${lb ? fmtDate(lb.slice(0, 10)) : 'never'}</b></div>
    <div class="hint" style="margin-top:8px">Your data lives only on this phone, inside this app. It is never uploaded anywhere. If the phone is lost, reset, or the app is deleted, the data goes with it, so save a backup every week or so (e.g. to Files / iCloud Drive / Google Drive, or send it to yourself).</div>
  </section>
  <section class="card"><h2>Save & share</h2>
    <button class="btn block" data-act="exportJSON">Full backup (.json)</button>
    <div class="hint">Restores everything into this app on any phone.</div>
    <button class="btn ghost block" data-act="exportMD">Intake + labs summary (.md, readable)</button>
    <div class="hint">Easy to read. Good for sending to whoever is helping with the research, or showing a doctor.</div>
    <button class="btn ghost block" data-act="exportCSV">Daily diary spreadsheet (.csv)</button>
    <button class="btn ghost block" data-act="exportLabsCSV">Lab results spreadsheet (.csv)</button>
  </section>
  <section class="card"><h2>Restore from a backup</h2>
    <button class="btn ghost block" data-act="importMerge">Merge a backup into this phone</button>
    <div class="hint">Adds days and results from the file; keeps the newer version of any day that is in both.</div>
    <button class="btn ghost block" data-act="importReplace">Replace everything with a backup</button>
    <input type="file" id="fileIn" accept=".json,application/json" class="hidden">
  </section>
  <section class="card"><h2>After-meal reminders</h2>
    <div class="hint">A notification 30 minutes and 1 hour after each meal you log for today, so delayed reactions get written down. ${push ? '<b>On for this phone.</b>' : 'Off.'}</div>
    ${push ? `<div class="row"><button class="btn ghost" data-act="pushTest" data-v="0">Send a test now</button><button class="btn ghost" data-act="pushTest" data-v="2">Test in 2 min</button></div>
      <div class="hint">For the 2-minute test, lock the phone and wait: that's how the real reminders arrive.</div>
      <button class="btn danger block" data-act="pushOff">Turn reminders off</button>`
    : `<button class="btn block" data-act="pushOn">Turn on meal reminders</button>
      <div class="hint">${/iPhone|iPad|iPod/.test(navigator.userAgent) ? 'On iPhone this only works from the home screen app (iOS 16.4 or newer). ' : ''}When asked, allow notifications.</div>`}
    <div class="hint">How it stays private: a tiny reminder service only gets a random code and the time to buzz. It never sees what you ate or how you feel; the phone fills in the words when the reminder arrives.</div>
  </section>
  <section class="card"><h2>Storage protection</h2>
    <div class="hint">${persistState === 'yes' ? 'The browser has agreed to keep this data even when storage runs low.' : persistState === 'no' ? 'The browser has not promised to keep this data. Installing to the home screen and regular backups are the protection.' : 'Ask the browser to keep this data even when storage runs low.'}</div>
    ${persistState !== 'yes' ? '<button class="btn ghost block" data-act="persist">Ask to protect storage</button>' : ''}
  </section>
  <section class="card"><h2>About</h2>
    <div class="hint">A private symptom diary. Works offline once installed. Not medical advice: keep taking prescribed medicines unless a doctor changes them, and in an emergency use epinephrine if prescribed and call 911.</div>
    <button class="btn danger block" data-act="wipe">Delete all data on this phone</button>
  </section>`;
}
function stamp() { return today(); }
async function shareOrDownload(name, text, type) {
  const blob = new Blob([text], { type });
  let file = null;
  try { file = new File([blob], name, { type }); } catch (e) { /* old browsers */ }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}
async function exportJSON() {
  writeNow();
  const out = Object.assign({}, db, { exportedAt: new Date().toISOString() });
  const ok = await shareOrDownload(`symptom-diary-backup-${stamp()}.json`, JSON.stringify(out, null, 1), 'application/json');
  if (ok) { db.settings.lastBackup = new Date().toISOString(); writeNow(); render(); toast('Backup saved'); }
}
const csvCell = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const csv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
function exportCSV() {
  const dates = Object.keys(db.diary).sort();
  const symKeys = allSyms().map(s => s[0]).filter(k => dates.some(d => k in (db.diary[d].sym || {})));
  const head = ['date', 'overall_0_10', ...symKeys.map(k => symLabel(k)), 'flare_time', 'sleep_hours', 'sleep_quality', 'woke_1_3am', 'stress_0_10',
    'exercise', 'exercise_min', 'exercise_symptoms', 'bristol', 'cycle_day', 'period_started', 'meals', 'leftovers', 'meal_checkins', 'meds_supplements', 'suspected_trigger', 'notes'];
  const rows = dates.map(d => { const e = db.diary[d];
    return [d, e.overall, ...symKeys.map(k => k in (e.sym || {}) ? (e.sym[k] == null ? 'yes' : e.sym[k]) : ''), e.flareTime, e.sleep, e.sleepQ, e.woke13, e.stress,
      e.exType, e.exMin, e.exReact, e.bristol, e.cycle || cycleDay(d) || '', db.settings.periodStarts.includes(d) ? 'yes' : '',
      (e.meals || []).map(m => `${m.t ? m.t + ' ' : ''}${m.what}${m.left ? ' (leftover)' : ''}`).join('; '),
      (e.meals || []).some(m => m.left) ? 'yes' : '',
      (e.meals || []).filter(m => m.c30 || m.c60).map(m => `${m.what}: ` + CI_OFFS.filter(o => m['c' + o]).map(o => { const c = m['c' + o]; return `${ciLabel(o)} ${c.none ? 'fine' : (c.s ?? '?') + '/10'}${c.sym && c.sym.length ? ' (' + c.sym.map(symLabel).join(', ') + ')' : ''}${c.note ? ' "' + c.note + '"' : ''}`; }).join(', ')).join('; '),
      (e.meds || []).map(m => `${m.t ? m.t + ' ' : ''}${m.name}${m.dose ? ' ' + m.dose : ''}`).join('; '), e.trigger, e.notes]; });
  shareOrDownload(`symptom-diary-${stamp()}.csv`, csv([head, ...rows]), 'text/csv');
}
function exportLabsCSV() {
  const rows = db.labs.slice().sort((a, b) => (a.test + a.date).localeCompare(b.test + b.date))
    .map(l => [l.date, l.test, l.value, l.units, l.low, l.high, l.rangeText, labFlag(l), l.notes]);
  shareOrDownload(`lab-results-${stamp()}.csv`, csv([['date', 'test', 'value', 'units', 'ref_low', 'ref_high', 'ref_as_written', 'flag', 'notes'], ...rows]), 'text/csv');
}
function exportMD() {
  const I = db.intake; const L = [];
  L.push(`# Intake answers and lab results`, ``, `*Exported ${today()} from the symptom diary app.*`, ``);
  for (const sec of INTAKE) {
    if (!answered(sec)[0]) continue;
    L.push(`## ${sec.id}. ${sec.title}`, ``);
    for (const [k, type, label] of sec.q) {
      if (type === 'note') continue;
      if (type === 'symtable') {
        const rows = INTAKE_SYMS.filter(([s]) => ['sev', 'freq', 'note'].some(f => !isEmpty(I[`B.${s}.${f}`])));
        if (rows.length) { L.push(`| Symptom | Severity 0–10 | How often | Notes |`, `|---|---|---|---|`); rows.forEach(([s, l]) => L.push(`| ${l} | ${I[`B.${s}.sev`] ?? ''} | ${I[`B.${s}.freq`] ?? ''} | ${(I[`B.${s}.note`] ?? '').replace(/\|/g, '/')} |`)); L.push(''); }
        continue;
      }
      if (type === 'medtable') {
        const ms = db.intakeMeds.filter(m => m.item);
        if (ms.length) { L.push(`| Item | Dose | Times/day | Since | Helps? |`, `|---|---|---|---|---|`); ms.forEach(m => L.push(`| ${[m.item, m.dose, m.times, m.since, m.helps].map(x => (x ?? '').replace(/\|/g, '/')).join(' | ')} |`)); L.push(''); }
        continue;
      }
      if (type === 'stand') {
        const rs = STAND.filter(([s]) => I[`I_stand.${s}.hr`] || I[`I_stand.${s}.bp`]);
        if (rs.length) { L.push(`**Stand test**`, ``, `| When | HR | BP |`, `|---|---|---|`); rs.forEach(([s, l]) => L.push(`| ${l} | ${I[`I_stand.${s}.hr`] ?? ''} | ${I[`I_stand.${s}.bp`] ?? ''} |`)); const r = standRise(); if (r != null) L.push('', `HR rise on standing: ${r} bpm`); L.push(''); }
        continue;
      }
      if (!isEmpty(I[k])) L.push(`- **${label}** ${String(I[k]).replace(/\n/g, ' ')}`);
    }
    L.push('');
  }
  L.push(`## Lab results`, ``);
  if (db.labs.length) {
    L.push(`| Date | Test | Value | Units | Reference range | Flag | Notes |`, `|---|---|---|---|---|---|---|`);
    db.labs.slice().sort((a, b) => (a.test + a.date).localeCompare(b.test + b.date)).forEach(l => {
      const f = labFlag(l);
      L.push(`| ${l.date || ''} | ${l.test} | ${l.value} | ${l.units || ''} | ${l.low || l.high ? `${l.low || ''}–${l.high || ''}` : l.rangeText || ''} | ${f === 'ok' ? '' : f} | ${(l.notes || '').replace(/\|/g, '/')} |`);
    });
  } else L.push('None entered yet.');
  const dates = Object.keys(db.diary).sort();
  if (dates.length) {
    const ov = dates.map(d => num(db.diary[d].overall)).filter(v => v != null);
    L.push('', `## Diary summary`, '', `${dates.length} days logged, ${dates[0]} to ${dates[dates.length - 1]}${ov.length ? `; average overall score ${avg(ov).toFixed(1)}/10` : ''}. Full detail is in the diary CSV.`);
  }
  shareOrDownload(`intake-summary-${stamp()}.md`, L.join('\n'), 'text/markdown');
}
let importMode = 'merge';
function pickFile(mode) {
  importMode = mode;
  const f = $('#fileIn'); f.value = '';
  f.onchange = async () => {
    const file = f.files[0]; if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { toast('That file is not a valid backup'); return; }
    if (!data || data.app !== 'symptom-diary') { toast('That file is not a backup from this app'); return; }
    data = normalize(data);
    const n = Object.keys(data.diary).length;
    if (importMode === 'replace') {
      if (!confirm(`Replace everything on this phone with the backup (${n} diary days, ${data.labs.length} lab results)?`)) return;
      delete data.exportedAt; db = data;
    } else mergeIn(data);
    writeNow(); render(); toast(importMode === 'replace' ? 'Backup restored' : 'Backup merged');
  };
  f.click();
}
function mergeIn(o) {
  for (const [d, e] of Object.entries(o.diary)) {
    const mine = db.diary[d];
    if (!mine || (e.updated || '') > (mine.updated || '')) db.diary[d] = e;
  }
  for (const l of o.labs) {
    const i = db.labs.findIndex(x => x.id === l.id);
    if (i < 0) db.labs.push(l); else if ((l.updated || '') > (db.labs[i].updated || '')) db.labs[i] = l;
  }
  for (const [k, v] of Object.entries(o.intake)) if (isEmpty(db.intake[k])) db.intake[k] = v;
  if (!db.intakeMeds.some(m => m.item)) db.intakeMeds = o.intakeMeds;
  const s = db.settings, t = o.settings;
  s.medList = [...new Set(s.medList.concat(t.medList))];
  s.periodStarts = [...new Set(s.periodStarts.concat(t.periodStarts))].sort();
  t.customSymptoms.forEach(c => { if (!s.customSymptoms.some(x => x.k === c.k)) s.customSymptoms.push(c); });
}

/* ---------- boot ---------- */
window.go = go;
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'sd-open') openCheckin(e.data.r); });
const ciParam = new URLSearchParams(location.search).get('ci');
if (ciParam) history.replaceState(null, '', location.pathname);
render();
askPersist(false);
writeLabels(); localSchedule();
if (ciParam) setTimeout(() => openCheckin(ciParam), 50);
let lastDue = dueCheckins().length;
const busyNow = () => document.querySelector('.modal') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
setInterval(() => { const n = dueCheckins().length; if (n !== lastDue) { lastDue = n; if (tab === 'today' && cur === today() && !busyNow()) render(); } }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && tab === 'today' && !busyNow()) { render(); localSchedule(); } });
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
// roll "today" over if the app stays open past midnight
let lastDay = today();
setInterval(() => { if (today() !== lastDay) { if (cur === lastDay) cur = today(); lastDay = today(); if (tab === 'today') render(); } }, 60000);
