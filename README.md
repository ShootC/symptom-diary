# Symptom Diary

A small, private, offline-first web app for keeping a daily symptom diary, an intake questionnaire, and blood test results on a phone.

**Privacy:** all entries are stored only on the device (browser `localStorage`). The app never sends data anywhere and this repository contains no personal data. Backups are files the user saves or shares themselves.

## Use it
1. Open the site on the phone (iPhone: Safari; Android: Chrome).
2. Install it: iPhone → Share → *Add to Home Screen*. Android → menu ⋮ → *Install app*.
3. Open it from the home screen icon. It works offline.
4. Save a backup from the **Backup** tab every week or so.

## Features
- **Today:** overall score, tap-to-add symptoms with 0–10 sliders, food (with a leftovers flag), meds/supplements quick-log, sleep, stress, exercise, Bristol scale, cycle day, suspected trigger, notes.
- **History:** trend chart (overall, stress, sleep), most frequent symptoms, simple pattern comparisons, list of days.
- **Intake:** full questionnaire (timeline, symptoms, triggers, gut, meds, hormones, environment, lifestyle, hEDS/POTS screen with stand test, infections, what helps).
- **Labs:** value, units, date, and reference range for each result; flags high/low.
- **Backup:** full JSON backup and restore/merge, diary CSV, labs CSV, and a readable Markdown summary of intake + labs.

Not medical advice. Plain HTML/CSS/JS, no build step, no dependencies.
