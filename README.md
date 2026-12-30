# Health Kick

A suite of small, offline-first web apps for one body-recomposition plan: a start weight, a goal weight and a date. Everything runs in the browser and data stays on the device (localStorage).

## First run

Open `index.html`. The Today card asks you to set up a plan (`plan.html`):

- **Goal:** start weight, start date, goal weight, goal date.
- **About you (optional):** sex, age, height and activity give a starting calorie estimate (Mifflin-St Jeor). Or set calories yourself.
- **Training:** usual days, weekly floor and bonus, make-up day, training block start.
- **Sport season:** off-season or in season, game days and no-training days. In season, the training app won't serve Legs within two days of a game.
- **Hold weeks:** holidays and trips. Target is maintenance on those days, and the line is spread over the remaining days so the goal date doesn't move.
- **Hard blocks and breaks (optional):** for example 28 hard days then 14 off. Each bad day in a hard block takes a day off the next break, down to a minimum. Breaks are maintenance and work like hold weeks, so the goal date stays put.
- **Year in parts (optional):** a week counter to the goal date, split into fifths (or 2 to 6 parts). Each part has one major goal and ends with a check-in: measure again, compare, and choose whether to use recalculated targets. Restarts of the line are kept in `plan.rebases`, so past targets stay as they were.
- **Weekly goals:** gym sessions, food days, sprints and steps, by phase.
- **Weekly check-in day** and **household names** (for the adult plates in Fuel's set menus).

Nothing personal is hardcoded. Weights are in kg.

## Apps

| Page | What it does |
|---|---|
| `index.html` | Today: next session, food left, weight vs the line. Reports, body and hub settings below. |
| `progress.html` | Weekly goals, hard block calendar, trend vs planned line, weigh-ins, weekly review, calorie check, monthly goals (`hk-goals.js`). |
| `blueprint.html` | Training: splits, progression, live session logging, recovery, strength levels, week floor, game-day swap. Engine in `hk-train.js`. |
| `aifood.html` | Food log (natural language), reads targets from the plan. |
| `fuel.html` | High-protein meal library, week planner and family set menus. |
| `plan.html` | Plan setup and settings, export/import. |
| `mobility.html`, `cardio.html`, `sleep.html`, `water.html`, `drinks.html`, `weekly.html` | Optional trackers, in More. |

## How targets work

`hk-plan.js` is loaded in the `<head>` of the hub, training, food, Fuel, plan and progress pages. On every load it computes today's targets from the plan and writes them into `ft6.goals`, so every app that reads `ft6.goals` follows the plan.

- **Line:** straight from start to goal across non-hold days, with a target for the end of each month.
- **Trend:** a time-aware exponential average of daily weights, so single readings matter less.
- **Calories:** estimated maintenance minus the deficit the line needs (or your fixed number). Hold days are maintenance.
- **Protein:** g per kg of goal weight (default 2.0).
- **Calorie check:** after about two weeks of weigh-ins and 10 logged food days, Progress compares intake with the trend and suggests a better target. It never applies it on its own.
- **Unlogged days** are left out of averages. In a hard block they count as bad unless you mark them good or turn that off.
- **Bad day:** more than 10% over the calorie target that applied that day (kept in `plan.cycle.limits`). Marks set by hand are in `plan.cycle.marks` and win.
- **Drift:** if the trend sits more than 1 kg behind the line for two weeks, Progress offers to restart the line from today and keep the goal date.

## Data keys

| Key | Owner | Notes |
|---|---|---|
| `ft6` | hub + most apps | Workouts, meals, bodyweight, goals, and `plan` (the plan config, below). |
| `bp_weights` | training | Progression history and `_meta` (rotation position, overrides, `swapToday`, `skipAt`). |
| `hk_train` | training | Split, goal, session length, gyms, movements to avoid, supersets, own exercises and routine, current session names. |
| `hk_train_draft` | training | Unfinished session. Cleared on save or the next day. Not in backups. |
| `fuel1` | Fuel | Meal library, week plan, set-menu ticks. |
| `fuelPlan` | Fuel → food | Published week plan the food log quick-adds from. |
| `mobility_v1` | mobility | Mobility routines. |
| `hk_backup_pre_plan` | plan setup | Copy of `ft6` taken the first time a plan is saved. |

`ft6.plan`:

```json
{
  "v": 1, "setupDone": true,
  "startWeight": 0, "startDate": "YYYY-MM-DD", "goalWeight": 0, "goalDate": "YYYY-MM-DD",
  "sex": "m|f", "age": 0, "height": 0, "activity": 1.55,
  "proteinPerKg": 2.0, "kcalOverride": null, "proteinOverride": null, "tdeeOverride": null,
  "holds": [{"from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "label": ""}],
  "training": {"days": [1,3,5], "makeUp": 6, "floor": 3, "bonus": 4, "blockStart": "YYYY-MM-DD"},
  "season": {"mode": "off|in", "gameDays": [], "noTrainDays": [], "noTrainLabel": ""},
  "weighDay": 0,
  "household": {"adult1": "", "adult2": ""},
  "reviews": [{"weekOf": "YYYY-MM-DD", "avg": 0, "sessions": 0, "protein": 0, "note": ""}]
}
```

Days of the week are 0 = Sunday to 6 = Saturday.

## Backup

Plan → Your data → Export backup downloads a JSON file of all the keys above (not the API key). Import restores it on any device.

## Run locally

Any static server works:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Offline

`sw.js` tries the network first and falls back to the last saved copy, so new versions show straight away and the gym with no signal still works.

## Look and reminders

- **Kits:** colours live in `hk-design.css` under `:root` (away), `[data-kit=home]` and `[data-kit=classic]`. The choice is saved in `hk_kit`. Fonts are Saira Condensed and Plus Jakarta Sans (SIL Open Font License), served from this repo.
- **Goal moment:** `hk-fx.js` plays once for each weekly goal scored.
- **Reminders:** `hk-notify.js` writes the next ten days of reminders from the plan each time the app is used, and `sw.js` shows them when Android wakes it (installed app only, roughly once or twice a day). Three a day at most, 6am to 10pm. Exact times come from the calendar file. Nothing is sent to a server.
