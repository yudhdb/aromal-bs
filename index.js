#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const VERSION = '0.1.0';

const VALID_STATUSES = ['done', 'in_progress', 'pending', 'blocked', 'skipped'];

const STATUS_ALIASES = {
  done: 'done',
  complete: 'done',
  completed: 'done',
  finished: 'done',
  closed: 'done',
  checked: 'done',
  ok: 'done',
  pass: 'done',
  in_progress: 'in_progress',
  'in-progress': 'in_progress',
  inprogress: 'in_progress',
  wip: 'in_progress',
  active: 'in_progress',
  started: 'in_progress',
  pending: 'pending',
  todo: 'pending',
  open: 'pending',
  queued: 'pending',
  waiting: 'pending',
  blocked: 'blocked',
  stuck: 'blocked',
  escalated: 'blocked',
  failed: 'blocked',
  issue: 'blocked',
  skipped: 'skipped',
  skip: 'skipped',
  na: 'skipped',
  'n/a': 'skipped',
  deferred: 'skipped',
};

const VALID_PRIORITIES = ['critical', 'high', 'medium', 'low'];

const PRIORITY_ALIASES = {
  critical: 'critical',
  crit: 'critical',
  p0: 'critical',
  urgent: 'critical',
  high: 'high',
  p1: 'high',
  medium: 'medium',
  med: 'medium',
  normal: 'medium',
  p2: 'medium',
  low: 'low',
  p3: 'low',
  minor: 'low',
};

const STATUS_LABELS = {
  done: 'Completed',
  in_progress: 'In Progress',
  pending: 'Pending',
  blocked: 'Blocked / Escalated',
  skipped: 'Skipped / N/A',
};

/**
 * Normalize a task status string into one of the canonical statuses.
 * @param {string} rawStatus
 * @returns {string}
 */
function normalizeStatus(rawStatus) {
  if (rawStatus === undefined || rawStatus === null || String(rawStatus).trim() === '') {
    return 'pending';
  }
  const key = String(rawStatus).trim().toLowerCase();
  if (STATUS_ALIASES[key]) {
    return STATUS_ALIASES[key];
  }
  throw new Error(
    `Invalid task status "${rawStatus}". Supported values: ${VALID_STATUSES.join(', ')}.`
  );
}

/**
 * Normalize a priority string into critical, high, medium, or low.
 * @param {string} rawPriority
 * @returns {string}
 */
function normalizePriority(rawPriority) {
  if (rawPriority === undefined || rawPriority === null || String(rawPriority).trim() === '') {
    return 'medium';
  }
  const key = String(rawPriority).trim().toLowerCase();
  if (PRIORITY_ALIASES[key]) {
    return PRIORITY_ALIASES[key];
  }
  throw new Error(
    `Invalid priority "${rawPriority}". Supported values: ${VALID_PRIORITIES.join(', ')}.`
  );
}

/**
 * Normalize and validate a single checklist task item.
 * @param {object} item
 * @param {number} [index]
 * @returns {object}
 */
function normalizeTask(item, index = 0) {
  if (!item || typeof item !== 'object') {
    throw new Error(`Task at index ${index} must be an object.`);
  }

  const rawTitle = item.title !== undefined ? item.title : item.task;
  if (!rawTitle || String(rawTitle).trim() === '') {
    throw new Error(`Task at index ${index} is missing a non-empty "title".`);
  }

  const rawAssignee =
    item.assignee !== undefined
      ? item.assignee
      : item.owner !== undefined
      ? item.owner
      : 'Unassigned';

  const status = normalizeStatus(item.status);
  const priority = normalizePriority(item.priority);

  return {
    id: item.id !== undefined ? String(item.id) : `TASK-${String(index + 1).padStart(3, '0')}`,
    title: String(rawTitle).trim(),
    status,
    assignee: String(rawAssignee).trim() || 'Unassigned',
    priority,
    category: item.category ? String(item.category).trim() : item.area ? String(item.area).trim() : 'General',
    dueTime: item.dueTime ? String(item.dueTime).trim() : '',
    notes: item.notes ? String(item.notes).trim() : '',
  };
}

/**
 * Normalize and validate an array of task items.
 * @param {Array<object>} tasks
 * @returns {Array<object>}
 */
function normalizeTasks(tasks) {
  if (!Array.isArray(tasks)) {
    throw new Error('Expected "tasks" to be an array.');
  }
  return tasks.map((item, idx) => normalizeTask(item, idx));
}

/**
 * Parse a single CSV line respecting quoted fields and escaped double quotes.
 * @param {string} line
 * @returns {Array<string>}
 */
function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parse CSV text into normalized task objects.
 * @param {string} csvText
 * @returns {Array<object>}
 */
function parseCSV(csvText) {
  if (!csvText || !String(csvText).trim()) {
    return [];
  }
  const lines = String(csvText)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim() !== '');

  if (lines.length === 0) {
    return [];
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const tasks = [];

  for (let i = 1; i < lines.length; i += 1) {
    const values = parseCsvLine(lines[i]);
    const record = {};
    headers.forEach((header, idx) => {
      record[header] = values[idx] !== undefined ? values[idx] : '';
    });
    tasks.push(
      normalizeTask(
        {
          id: record.id,
          title: record.title || record.task || record.item,
          status: record.status,
          assignee: record.assignee || record.owner,
          priority: record.priority,
          category: record.category || record.area || record.department,
          dueTime: record.duetime || record.due_time || record.due,
          notes: record.notes || record.comment,
        },
        i - 1
      )
    );
  }

  return tasks;
}

/**
 * Parse JSON input (either an array of tasks or an object with metadata + tasks).
 * @param {string} jsonText
 * @returns {{ tasks: Array<object>, meta: object }}
 */
function parseJSON(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (Array.isArray(parsed)) {
    return { tasks: normalizeTasks(parsed), meta: {} };
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.tasks)) {
    const meta = {
      shift: parsed.shift || '',
      date: parsed.date || '',
      facility: parsed.facility || '',
      from: parsed.from || parsed.handoffFrom || '',
      to: parsed.to || parsed.handoffTo || '',
    };
    return { tasks: normalizeTasks(parsed.tasks), meta };
  }
  throw new Error('JSON input must be an array of tasks or an object containing a "tasks" array.');
}

/**
 * Compute completion counts, rates, blocker list, and assignee/category breakdowns.
 * @param {Array<object>} rawTasks
 * @returns {object}
 */
function computeSummary(rawTasks) {
  const tasks = normalizeTasks(rawTasks);
  const counts = {
    total: tasks.length,
    done: 0,
    in_progress: 0,
    pending: 0,
    blocked: 0,
    skipped: 0,
  };

  const byAssignee = {};
  const byCategory = {};
  const byPriority = { critical: 0, high: 0, medium: 0, low: 0 };
  const blockers = [];

  for (const task of tasks) {
    counts[task.status] += 1;
    byPriority[task.priority] += 1;

    if (!byAssignee[task.assignee]) {
      byAssignee[task.assignee] = {
        total: 0,
        done: 0,
        in_progress: 0,
        pending: 0,
        blocked: 0,
        skipped: 0,
      };
    }
    byAssignee[task.assignee].total += 1;
    byAssignee[task.assignee][task.status] += 1;

    if (!byCategory[task.category]) {
      byCategory[task.category] = {
        total: 0,
        done: 0,
        in_progress: 0,
        pending: 0,
        blocked: 0,
        skipped: 0,
      };
    }
    byCategory[task.category].total += 1;
    byCategory[task.category][task.status] += 1;

    if (task.status === 'blocked' || (task.priority === 'critical' && task.status !== 'done' && task.status !== 'skipped')) {
      blockers.push(task);
    }
  }

  const actionableTotal = counts.total - counts.skipped;
  const completionRate = actionableTotal === 0 ? 100 : Math.round((counts.done / actionableTotal) * 100);
  const isReadyForHandoff = counts.blocked === 0 && counts.pending === 0 && counts.in_progress === 0;

  return {
    total: counts.total,
    actionableTotal,
    done: counts.done,
    inProgress: counts.in_progress,
    pending: counts.pending,
    blocked: counts.blocked,
    skipped: counts.skipped,
    completionRate,
    isReadyForHandoff,
    blockers,
    byAssignee,
    byCategory,
    byPriority,
  };
}

/**
 * Render an ASCII progress bar for Markdown/text reports.
 * @param {number} percent
 * @param {number} [width]
 * @returns {string}
 */
function renderProgressBar(percent, width = 20) {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  return `[${'#'.repeat(filled)}${'-'.repeat(empty)}] ${clamped}%`;
}

/**
 * Format a single task line in Markdown.
 * @param {object} task
 * @returns {string}
 */
function formatTaskMarkdownLine(task) {
  const checkbox = task.status === 'done' ? '[x]' : '[ ]';
  const tags = [];
  if (task.status === 'blocked') tags.push('BLOCKED');
  if (task.status === 'in_progress') tags.push('IN PROGRESS');
  if (task.status === 'skipped') tags.push('SKIPPED');
  if (task.priority === 'critical' || task.priority === 'high') {
    tags.push(task.priority.toUpperCase());
  }
  const tagPrefix = tags.length > 0 ? `**[${tags.join(' | ')}]** ` : '';
  const dueSuffix = task.dueTime ? ` *(Due: ${task.dueTime})*` : '';
  const notesSuffix = task.notes ? `\n  - Note: ${task.notes}` : '';
  return `- ${checkbox} ${tagPrefix}${task.title} — **@${task.assignee}** (${task.category})${dueSuffix}${notesSuffix}`;
}

/**
 * Format a structured Markdown shift-handoff report with completion counts.
 * @param {Array<object>} rawTasks
 * @param {object} [options]
 * @returns {string}
 */
function formatMarkdownReport(rawTasks, options = {}) {
  const tasks = normalizeTasks(rawTasks);
  const summary = computeSummary(tasks);

  const shift = options.shift || 'Daily Operations';
  const date = options.date || new Date().toISOString().slice(0, 10);
  const facility = options.facility || 'Main Facility';
  const fromLead = options.from || 'Outgoing Lead';
  const toLead = options.to || 'Incoming Lead';
  const groupBy = options.groupBy || 'status';

  const lines = [];
  lines.push(`# Shift Handoff Report: ${shift}`);
  lines.push('');
  lines.push(`- **Date:** ${date}`);
  lines.push(`- **Facility:** ${facility}`);
  lines.push(`- **Handoff:** ${fromLead} -> ${toLead}`);
  lines.push(
    `- **Handoff Status:** ${
      summary.isReadyForHandoff ? 'READY (All actionable items completed)' : 'ACTION REQUIRED (Open or blocked items remain)'
    }`
  );
  lines.push('');

  lines.push('## Completion Summary');
  lines.push('');
  lines.push(`Progress: \`${renderProgressBar(summary.completionRate)}\` (${summary.done}/${summary.actionableTotal} actionable completed)`);
  lines.push('');
  lines.push('| Metric | Count |');
  lines.push('| --- | ---: |');
  lines.push(`| Total Tasks | ${summary.total} |`);
  lines.push(`| Completed | ${summary.done} |`);
  lines.push(`| In Progress | ${summary.inProgress} |`);
  lines.push(`| Pending | ${summary.pending} |`);
  lines.push(`| Blocked / Escalated | ${summary.blocked} |`);
  lines.push(`| Skipped / N/A | ${summary.skipped} |`);
  lines.push(`| Completion Rate | ${summary.completionRate}% |`);
  lines.push('');

  if (summary.blockers.length > 0) {
    lines.push('## Escalations & Blockers');
    lines.push('');
    for (const blocker of summary.blockers) {
      lines.push(formatTaskMarkdownLine(blocker));
    }
    lines.push('');
  }

  lines.push('## Shift Checklist');
  lines.push('');

  if (tasks.length === 0) {
    lines.push('_No tasks recorded for this shift._');
    lines.push('');
  } else if (groupBy === 'category') {
    const categories = Object.keys(summary.byCategory).sort();
    for (const category of categories) {
      const catSummary = summary.byCategory[category];
      lines.push(`### ${category} (${catSummary.done}/${catSummary.total} done)`);
      lines.push('');
      for (const task of tasks.filter((t) => t.category === category)) {
        lines.push(formatTaskMarkdownLine(task));
      }
      lines.push('');
    }
  } else if (groupBy === 'none') {
    for (const task of tasks) {
      lines.push(formatTaskMarkdownLine(task));
    }
    lines.push('');
  } else {
    const order = ['blocked', 'in_progress', 'pending', 'done', 'skipped'];
    for (const status of order) {
      const group = tasks.filter((t) => t.status === status);
      if (group.length === 0) continue;
      lines.push(`### ${STATUS_LABELS[status]} (${group.length})`);
      lines.push('');
      for (const task of group) {
        lines.push(formatTaskMarkdownLine(task));
      }
      lines.push('');
    }
  }

  const assignees = Object.keys(summary.byAssignee).sort();
  if (assignees.length > 0) {
    lines.push('## Assignee Breakdown');
    lines.push('');
    lines.push('| Assignee | Total | Done | In Progress | Pending | Blocked |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const name of assignees) {
      const stats = summary.byAssignee[name];
      lines.push(
        `| ${name} | ${stats.total} | ${stats.done} | ${stats.in_progress} | ${stats.pending} | ${stats.blocked} |`
      );
    }
    lines.push('');
  }

  lines.push('## Sign-Off');
  lines.push('');
  lines.push(`- Outgoing Lead (${fromLead}): ______________________`);
  lines.push(`- Incoming Lead (${toLead}): ______________________`);

  return lines.join('\n');
}

/**
 * Format a structured JSON shift-handoff report.
 * @param {Array<object>} rawTasks
 * @param {object} [options]
 * @returns {string}
 */
function formatJSONReport(rawTasks, options = {}) {
  const tasks = normalizeTasks(rawTasks);
  const summary = computeSummary(tasks);
  return JSON.stringify(
    {
      metadata: {
        shift: options.shift || 'Daily Operations',
        date: options.date || new Date().toISOString().slice(0, 10),
        facility: options.facility || 'Main Facility',
        from: options.from || 'Outgoing Lead',
        to: options.to || 'Incoming Lead',
        generatedAt: new Date().toISOString(),
      },
      summary,
      tasks,
    },
    null,
    2
  );
}

/**
 * Format a concise plain-text report for terminal output.
 * @param {Array<object>} rawTasks
 * @param {object} [options]
 * @returns {string}
 */
function formatTextReport(rawTasks, options = {}) {
  const tasks = normalizeTasks(rawTasks);
  const summary = computeSummary(tasks);
  const shift = options.shift || 'Daily Operations';
  const date = options.date || new Date().toISOString().slice(0, 10);

  const lines = [
    `SHIFT HANDOFF: ${shift} (${date})`,
    `Progress: ${renderProgressBar(summary.completionRate)}`,
    `Counts: ${summary.done} done | ${summary.inProgress} in progress | ${summary.pending} pending | ${summary.blocked} blocked | ${summary.skipped} skipped`,
    '',
  ];

  for (const task of tasks) {
    const marker = task.status === 'done' ? '[x]' : task.status === 'blocked' ? '[!]' : '[ ]';
    lines.push(`${marker} ${task.title} (@${task.assignee}) [${task.status}]`);
  }

  return lines.join('\n');
}

/**
 * Parse inline --task strings formatted as "title|status|assignee|priority|category".
 * @param {string} raw
 * @param {number} index
 * @returns {object}
 */
function parseInlineTask(raw, index = 0) {
  const parts = String(raw).split('|').map((part) => part.trim());
  return normalizeTask(
    {
      title: parts[0],
      status: parts[1] || 'pending',
      assignee: parts[2] || 'Unassigned',
      priority: parts[3] || 'medium',
      category: parts[4] || 'General',
    },
    index
  );
}

/**
 * Parse CLI arguments into an options object.
 * @param {Array<string>} argv
 * @returns {object}
 */
function parseCliArgs(argv) {
  const opts = {
    input: '',
    output: '',
    format: 'markdown',
    shift: '',
    date: '',
    facility: '',
    from: '',
    to: '',
    groupBy: 'status',
    strict: false,
    help: false,
    version: false,
    inlineTasks: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-v':
      case '--version':
        opts.version = true;
        break;
      case '-i':
      case '--input':
        opts.input = argv[++i] || '';
        break;
      case '-o':
      case '--output':
        opts.output = argv[++i] || '';
        break;
      case '-f':
      case '--format':
        opts.format = (argv[++i] || 'markdown').toLowerCase();
        break;
      case '--shift':
        opts.shift = argv[++i] || '';
        break;
      case '--date':
        opts.date = argv[++i] || '';
        break;
      case '--facility':
        opts.facility = argv[++i] || '';
        break;
      case '--from':
        opts.from = argv[++i] || '';
        break;
      case '--to':
        opts.to = argv[++i] || '';
        break;
      case '--group-by':
        opts.groupBy = (argv[++i] || 'status').toLowerCase();
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '-t':
      case '--task':
        if (argv[i + 1]) {
          opts.inlineTasks.push(parseInlineTask(argv[++i], opts.inlineTasks.length));
        }
        break;
      default:
        if (!arg.startsWith('-') && !opts.input) {
          opts.input = arg;
        } else {
          throw new Error(`Unknown CLI argument: ${arg}`);
        }
    }
  }

  return opts;
}

function getHelpText() {
  return [
    `shift-handoff v${VERSION} — Zero-dependency daily shift-handoff checklist generator`,
    '',
    'Usage:',
    '  shift-handoff --input checklist.json [options]',
    '  shift-handoff --task "Sanitize espresso bar|done|Aromal|high|Kitchen" [options]',
    '',
    'Options:',
    '  -i, --input <file>       Path to JSON or CSV checklist file',
    '  -t, --task <spec>        Inline task: "title|status|assignee|priority|category"',
    '  -f, --format <type>      Output format: markdown (default), json, text',
    '  -o, --output <file>      Write report to file instead of stdout',
    '      --shift <name>       Shift label (e.g., "Morning Shift")',
    '      --date <YYYY-MM-DD>  Shift date (defaults to today)',
    '      --facility <name>    Facility or site name',
    '      --from <name>        Outgoing shift lead',
    '      --to <name>          Incoming shift lead',
    '      --group-by <mode>    Group checklist by: status (default), category, none',
    '      --strict             Exit with code 2 if any blocked tasks exist',
    '  -v, --version            Show version number',
    '  -h, --help               Show this help message',
  ].join('\n');
}

/**
 * Execute the CLI workflow.
 * @param {Array<string>} [argv]
 * @returns {number} exit code
 */
function runCli(argv = process.argv.slice(2)) {
  try {
    const opts = parseCliArgs(argv);

    if (opts.help) {
      process.stdout.write(`${getHelpText()}\n`);
      return 0;
    }

    if (opts.version) {
      process.stdout.write(`${VERSION}\n`);
      return 0;
    }

    let tasks = [...opts.inlineTasks];
    let fileMeta = {};

    if (opts.input) {
      const resolved = path.resolve(opts.input);
      const raw = fs.readFileSync(resolved, 'utf8');
      if (resolved.toLowerCase().endsWith('.csv')) {
        tasks = tasks.concat(parseCSV(raw));
      } else {
        const parsed = parseJSON(raw);
        tasks = tasks.concat(parsed.tasks);
        fileMeta = parsed.meta;
      }
    }

    if (tasks.length === 0 && opts.inlineTasks.length === 0 && !opts.input) {
      process.stderr.write('No input provided. Run with --help for usage examples.\n');
      return 1;
    }

    const reportOptions = {
      shift: opts.shift || fileMeta.shift,
      date: opts.date || fileMeta.date,
      facility: opts.facility || fileMeta.facility,
      from: opts.from || fileMeta.from,
      to: opts.to || fileMeta.to,
      groupBy: opts.groupBy,
    };

    let outputText;
    if (opts.format === 'json') {
      outputText = formatJSONReport(tasks, reportOptions);
    } else if (opts.format === 'text' || opts.format === 'txt') {
      outputText = formatTextReport(tasks, reportOptions);
    } else {
      outputText = formatMarkdownReport(tasks, reportOptions);
    }

    if (opts.output) {
      fs.writeFileSync(path.resolve(opts.output), `${outputText}\n`, 'utf8');
    } else {
      process.stdout.write(`${outputText}\n`);
    }

    if (opts.strict) {
      const summary = computeSummary(tasks);
      if (summary.blocked > 0) {
        return 2;
      }
    }

    return 0;
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  const exitCode = runCli();
  process.exit(exitCode);
}

module.exports = {
  VERSION,
  VALID_STATUSES,
  VALID_PRIORITIES,
  STATUS_LABELS,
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
  getHelpText,
  runCli,
};
