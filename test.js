'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  VERSION,
  normalizeStatus,
  normalizePriority,
  normalizeTask,
  normalizeTasks,
  parseCsvLine,
  parseCSV,
  parseJSON,
  computeSummary,
  renderProgressBar,
  formatMarkdownReport,
  formatJSONReport,
  formatTextReport,
  parseInlineTask,
  parseCliArgs,
  runCli,
} = require('./index');

let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    process.stdout.write(`PASS: ${name}\n`);
  } catch (err) {
    process.stderr.write(`FAIL: ${name}\n${err.stack}\n`);
    process.exitCode = 1;
  }
}

test('normalizeStatus maps aliases and defaults empty values to pending', () => {
  assert.strictEqual(normalizeStatus('done'), 'done');
  assert.strictEqual(normalizeStatus('COMPLETED'), 'done');
  assert.strictEqual(normalizeStatus('wip'), 'in_progress');
  assert.strictEqual(normalizeStatus('in-progress'), 'in_progress');
  assert.strictEqual(normalizeStatus('todo'), 'pending');
  assert.strictEqual(normalizeStatus('stuck'), 'blocked');
  assert.strictEqual(normalizeStatus('n/a'), 'skipped');
  assert.strictEqual(normalizeStatus(''), 'pending');
  assert.strictEqual(normalizeStatus(null), 'pending');
  assert.throws(() => normalizeStatus('unknown_state'), /Invalid task status/);
});

test('normalizePriority maps aliases and validates unknown priorities', () => {
  assert.strictEqual(normalizePriority('p0'), 'critical');
  assert.strictEqual(normalizePriority('URGENT'), 'critical');
  assert.strictEqual(normalizePriority('high'), 'high');
  assert.strictEqual(normalizePriority('med'), 'medium');
  assert.strictEqual(normalizePriority('p3'), 'low');
  assert.strictEqual(normalizePriority(''), 'medium');
  assert.throws(() => normalizePriority('invalid_prio'), /Invalid priority/);
});

test('normalizeTask validates required title and applies defaults', () => {
  const task = normalizeTask({ title: '  Sanitize prep station  ', status: 'ok', assignee: '' }, 2);
  assert.strictEqual(task.id, 'TASK-003');
  assert.strictEqual(task.title, 'Sanitize prep station');
  assert.strictEqual(task.status, 'done');
  assert.strictEqual(task.assignee, 'Unassigned');
  assert.strictEqual(task.priority, 'medium');
  assert.strictEqual(task.category, 'General');

  assert.throws(() => normalizeTask({ status: 'done' }, 0), /missing a non-empty "title"/);
  assert.throws(() => normalizeTask(null, 0), /must be an object/);
});

test('parseCsvLine and parseCSV handle quoted commas and escaped quotes', () => {
  const line = 'TASK-1,"Check ""Walk-In"" cooler, top shelf",done,Aromal,high,Kitchen,14:00,"Temp at 3C"';
  const fields = parseCsvLine(line);
  assert.strictEqual(fields.length, 8);
  assert.strictEqual(fields[1], 'Check "Walk-In" cooler, top shelf');

  const csv = [
    'id,title,status,assignee,priority,category,dueTime,notes',
    line,
    'TASK-2,Restock lobby napkins,pending,Meera,low,Front Desk,,',
  ].join('\n');

  const tasks = parseCSV(csv);
  assert.strictEqual(tasks.length, 2);
  assert.strictEqual(tasks[0].title, 'Check "Walk-In" cooler, top shelf');
  assert.strictEqual(tasks[0].status, 'done');
  assert.strictEqual(tasks[0].priority, 'high');
  assert.strictEqual(tasks[1].assignee, 'Meera');
  assert.deepStrictEqual(parseCSV(''), []);
});

test('parseJSON handles both task arrays and metadata objects', () => {
  const arrayInput = JSON.stringify([{ title: 'Count cash drawer', status: 'done', assignee: 'Aromal' }]);
  const resA = parseJSON(arrayInput);
  assert.strictEqual(resA.tasks.length, 1);
  assert.deepStrictEqual(resA.meta, {});

  const objectInput = JSON.stringify({
    shift: 'Evening Shift',
    date: '2026-12-10',
    facility: 'Downtown Bistro',
    from: 'Aromal',
    to: 'Nikhil',
    tasks: [{ title: 'Lock patio doors', status: 'pending', assignee: 'Nikhil' }],
  });
  const resB = parseJSON(objectInput);
  assert.strictEqual(resB.meta.shift, 'Evening Shift');
  assert.strictEqual(resB.meta.facility, 'Downtown Bistro');
  assert.strictEqual(resB.tasks[0].status, 'pending');
});

test('computeSummary calculates completion counts, rate, blockers, and breakdowns', () => {
  const sampleTasks = [
    { title: 'Open POS terminals', status: 'done', assignee: 'Aromal', priority: 'high', category: 'Front Desk' },
    { title: 'Verify freezer temp', status: 'done', assignee: 'Aromal', priority: 'critical', category: 'Kitchen' },
    { title: 'Restock coffee beans', status: 'in_progress', assignee: 'Meera', priority: 'medium', category: 'Bar' },
    { title: 'Repair dishwasher drain', status: 'blocked', assignee: 'Ravi', priority: 'critical', category: 'Kitchen', notes: 'Waiting for plumber' },
    { title: 'Clean patio umbrellas', status: 'skipped', assignee: 'Meera', priority: 'low', category: 'Patio' },
  ];

  const summary = computeSummary(sampleTasks);
  assert.strictEqual(summary.total, 5);
  assert.strictEqual(summary.actionableTotal, 4);
  assert.strictEqual(summary.done, 2);
  assert.strictEqual(summary.inProgress, 1);
  assert.strictEqual(summary.pending, 0);
  assert.strictEqual(summary.blocked, 1);
  assert.strictEqual(summary.skipped, 1);
  assert.strictEqual(summary.completionRate, 50);
  assert.strictEqual(summary.isReadyForHandoff, false);
  assert.strictEqual(summary.blockers.length, 1);
  assert.strictEqual(summary.blockers[0].title, 'Repair dishwasher drain');
  assert.strictEqual(summary.byAssignee.Aromal.done, 2);
  assert.strictEqual(summary.byCategory.Kitchen.blocked, 1);
});

test('computeSummary marks handoff ready when all actionable items are done', () => {
  const tasks = [
    { title: 'Sanitize counters', status: 'done', assignee: 'Aromal' },
    { title: 'Seasonal patio check', status: 'skipped', assignee: 'Aromal' },
  ];
  const summary = computeSummary(tasks);
  assert.strictEqual(summary.completionRate, 100);
  assert.strictEqual(summary.isReadyForHandoff, true);
  assert.strictEqual(renderProgressBar(100, 10), '[##########] 100%');
});

test('formatMarkdownReport produces structured Markdown with completion counts and sections', () => {
  const tasks = [
    { title: 'Count register #1', status: 'done', assignee: 'Aromal', priority: 'high', category: 'Finance' },
    { title: 'Fix espresso steamer', status: 'blocked', assignee: 'Meera', priority: 'critical', category: 'Bar', notes: 'Pressure valve leaking' },
    { title: 'Mop back hallway', status: 'pending', assignee: 'Ravi', priority: 'low', category: 'Cleaning', dueTime: '22:30' },
  ];

  const md = formatMarkdownReport(tasks, {
    shift: 'Evening Shift',
    date: '2026-12-10',
    facility: 'Kochi Flagship',
    from: 'Aromal',
    to: 'Meera',
  });

  assert(md.includes('# Shift Handoff Report: Evening Shift'));
  assert(md.includes('- **Facility:** Kochi Flagship'));
  assert(md.includes('- **Handoff:** Aromal -> Meera'));
  assert(md.includes('| Total Tasks | 3 |'));
  assert(md.includes('| Completed | 1 |'));
  assert(md.includes('| Pending | 1 |'));
  assert(md.includes('| Blocked / Escalated | 1 |'));
  assert(md.includes('| Completion Rate | 33% |'));
  assert(md.includes('## Escalations & Blockers'));
  assert(md.includes('- [x] **[HIGH]** Count register #1 — **@Aromal** (Finance)'));
  assert(md.includes('- [ ] **[BLOCKED | CRITICAL]** Fix espresso steamer — **@Meera** (Bar)'));
  assert(md.includes('  - Note: Pressure valve leaking'));
  assert(md.includes('*(Due: 22:30)*'));
  assert(md.includes('## Assignee Breakdown'));
  assert(md.includes('| Aromal | 1 | 1 | 0 | 0 | 0 |'));
});

test('formatMarkdownReport supports grouping by category and none', () => {
  const tasks = [
    { title: 'Task A', status: 'done', assignee: 'Aromal', category: 'Kitchen' },
    { title: 'Task B', status: 'pending', assignee: 'Meera', category: 'Front Desk' },
  ];
  const byCategory = formatMarkdownReport(tasks, { groupBy: 'category' });
  assert(byCategory.includes('### Kitchen (1/1 done)'));
  assert(byCategory.includes('### Front Desk (0/1 done)'));

  const ungrouped = formatMarkdownReport(tasks, { groupBy: 'none' });
  assert(!ungrouped.includes('### Kitchen'));
  assert(ungrouped.includes('- [x] Task A'));
});

test('formatJSONReport and formatTextReport return valid structured output', () => {
  const tasks = [{ title: 'Close safe', status: 'done', assignee: 'Aromal' }];
  const jsonStr = formatJSONReport(tasks, { shift: 'Night', date: '2026-12-10' });
  const parsed = JSON.parse(jsonStr);
  assert.strictEqual(parsed.metadata.shift, 'Night');
  assert.strictEqual(parsed.summary.done, 1);

  const txt = formatTextReport(tasks, { shift: 'Night', date: '2026-12-10' });
  assert(txt.includes('SHIFT HANDOFF: Night (2026-12-10)'));
  assert(txt.includes('[x] Close safe (@Aromal) [done]'));
});

test('parseCliArgs and runCli handle inline tasks, file I/O, and --strict exit codes', () => {
  const parsed = parseCliArgs([
    '--task',
    'Check alarms|done|Aromal|high|Security',
    '--format',
    'json',
    '--strict',
  ]);
  assert.strictEqual(parsed.inlineTasks.length, 1);
  assert.strictEqual(parsed.format, 'json');
  assert.strictEqual(parsed.strict, true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-handoff-test-'));
  const inputFile = path.join(tmpDir, 'tasks.json');
  const outputFile = path.join(tmpDir, 'report.md');

  fs.writeFileSync(
    inputFile,
    JSON.stringify({
      shift: 'Morning',
      tasks: [
        { title: 'Open blinds', status: 'done', assignee: 'Aromal' },
        { title: 'Fix printer', status: 'blocked', assignee: 'Ravi' },
      ],
    }),
    'utf8'
  );

  const exitBlocked = runCli(['--input', inputFile, '--output', outputFile, '--strict']);
  assert.strictEqual(exitBlocked, 2);

  const written = fs.readFileSync(outputFile, 'utf8');
  assert(written.includes('# Shift Handoff Report: Morning'));
  assert(written.includes('| Blocked / Escalated | 1 |'));

  assert.strictEqual(runCli(['--version']), 0);
  assert.strictEqual(runCli(['--help']), 0);
  assert.strictEqual(VERSION, '0.1.0');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

process.stdout.write(`\nAll ${passed} test suites passed.\n`);
