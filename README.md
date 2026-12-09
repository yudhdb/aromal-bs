# aromal-bs (`shift-handoff`)

Zero-dependency Node.js CLI and library for generating structured daily shift-handoff and operations checklists in Markdown, JSON, and plain text.

Designed for small hospitality, food-service, retail, and operations teams that need consistent end-of-shift reporting, completion metrics, blocker escalations, and assignee accountability without heavy SaaS tooling.

## Features

- **Zero External Dependencies:** Built purely on Node.js standard library modules (`fs`, `path`, `assert`).
- **Multiple Input Formats:** Ingest shift checklists from structured JSON files, RFC-4180 CSV exports, or inline `--task` CLI flags.
- **Rich Output Formats:** Generate Markdown shift-handoff reports (with checkboxes, progress bars, completion tables, escalation callouts, assignee breakdowns, and sign-off lines), structured JSON, or concise plain text.
- **Flexible Grouping & Status Normalization:** Normalizes common status aliases (`completed`, `wip`, `in-progress`, `stuck`, `n/a`) and groups tasks by `status`, `category`, or flat order.
- **Strict Handoff Gate (`--strict`):** Exits with code `2` when unresolved `blocked` items exist—useful for automated shift-gate checks.

## Installation

Clone the repository and link the CLI globally, or install it locally:

```bash
git clone git@github.com:yudhdb/aromal-bs.git
cd aromal-bs
npm link
```

Verify the installation:

```bash
shift-handoff --version
shift-handoff --help
```

## CLI Usage

### 1. From a JSON Checklist File

Create a `shift.json` file:

```json
{
  "shift": "Evening Shift",
  "date": "2026-12-10",
  "facility": "Kochi Flagship Cafe",
  "from": "Aromal",
  "to": "Meera",
  "tasks": [
    {
      "title": "Sanitize espresso bar and steam wands",
      "status": "done",
      "assignee": "Aromal",
      "priority": "high",
      "category": "Bar"
    },
    {
      "title": "Verify walk-in cooler temperature (3C)",
      "status": "done",
      "assignee": "Ravi",
      "priority": "critical",
      "category": "Kitchen"
    },
    {
      "title": "Repair dishwasher drain valve",
      "status": "blocked",
      "assignee": "Ravi",
      "priority": "critical",
      "category": "Kitchen",
      "notes": "Technician scheduled for 08:00 tomorrow"
    },
    {
      "title": "Restock front-desk napkins and sleeves",
      "status": "pending",
      "assignee": "Meera",
      "priority": "low",
      "category": "Front Desk",
      "dueTime": "22:30"
    }
  ]
}
```

Generate a Markdown handoff report:

```bash
shift-handoff --input shift.json --output HANDOFF.md
```

### 2. From a CSV File

```bash
shift-handoff --input checklist.csv --shift "Morning Shift" --from "Meera" --to "Aromal" --group-by category
```

Expected CSV columns (case-insensitive):
`id,title,status,assignee,priority,category,dueTime,notes`

### 3. Quick Inline Tasks

```bash
shift-handoff \
  --shift "Night Audit" \
  --from "Aromal" \
  --to "Nikhil" \
  --task "Close POS batch|done|Aromal|high|Finance" \
  --task "Lock patio doors|done|Nikhil|medium|Security" \
  --task "Inspect HVAC thermostat|pending|Nikhil|low|Facilities"
```

### 4. JSON Output & Strict Mode

```bash
shift-handoff --input shift.json --format json --strict
```

## Programmatic API Usage

Require `aromal-bs` in any Node.js script:

```js
const {
  computeSummary,
  formatMarkdownReport,
  formatJSONReport,
  parseCSV,
} = require('aromal-bs');

const tasks = [
  { title: 'Count cash register #1', status: 'done', assignee: 'Aromal', priority: 'high', category: 'Finance' },
  { title: 'Clean ice machine', status: 'in_progress', assignee: 'Meera', priority: 'medium', category: 'Bar' },
  { title: 'Replace fry station filter', status: 'blocked', assignee: 'Ravi', priority: 'critical', category: 'Kitchen', notes: 'Part on backorder' },
];

const summary = computeSummary(tasks);
console.log(`Completion Rate: ${summary.completionRate}% (${summary.done}/${summary.actionableTotal})`);

const markdown = formatMarkdownReport(tasks, {
  shift: 'Evening Shift',
  date: '2026-12-10',
  facility: 'Main Store',
  from: 'Aromal',
  to: 'Meera',
  groupBy: 'status',
});

console.log(markdown);
```

## Running Tests

The test suite uses Node's built-in `assert` module with zero external test runners:

```bash
npm test
```

## Project Structure

```text
aromal-bs/
├── index.js       # Core library, parsers, summary analytics, formatters, and CLI entry point
├── test.js        # Unit and integration tests using Node's built-in assert module
├── package.json   # Package metadata, bin entry ("shift-handoff"), and test script
├── README.md      # Documentation, CLI/API examples, and project structure
└── LICENSE        # MIT License
```

## License

MIT — see [LICENSE](./LICENSE) for details.
