#!/usr/bin/env node
'use strict';

// Regenerates the project table and live-project list in README.md straight
// from the GitHub API, so a newly created repository shows up automatically.
// Usage: GITHUB_TOKEN=... node scripts/update_readme.js

const fs = require('fs');
const path = require('path');

const USERNAME = 'FiamzRrn';
const API = 'https://api.github.com';
const TOKEN = process.env.GITHUB_TOKEN || '';
const README = path.join(__dirname, '..', 'README.md');

// Repositories that should never be listed.
const SKIP = new Set([USERNAME.toLowerCase()]);
// Repositories without a live deployment.
const NO_DEMO = new Set(['motosync-app', 'f1-prediction', 'cuaca-python']);

const PROJECTS_START = '<!-- PROJECTS:START -->';
const PROJECTS_END = '<!-- PROJECTS:END -->';
const LIVE_START = '<!-- LIVE:START -->';
const LIVE_END = '<!-- LIVE:END -->';

// Friendlier titles than the raw repository names.
const TITLES = {
  'audit-article_system': 'WP Audit Dashboard',
  cafematch: 'CafeMatch',
  'f1-prediction': 'F1 Podium Prediction',
  'motosync-app': 'MotoSync',
  'classroom-html': 'Classroom',
  'cuaca-python': 'Cuaca Python',
};

const ICONS = {
  'audit-article_system': '📊',
  cafematch: '☕',
  'f1-prediction': '🏎️',
  'motosync-app': '🏨',
  'classroom-html': '🏫',
  'cuaca-python': '🌤️',
};

// Curated copy takes precedence over the raw repository description.
const DESCRIPTIONS = {
  'audit-article_system': 'Dashboard for auditing WordPress articles, SEO, and GEO readiness.',
  cafematch: 'An expert system for cafe recommendations in Semarang City, featuring forward chaining, location filtering, and an interactive map.',
  'f1-prediction': 'A machine learning pipeline that processes Formula 1 data and predicts podium finishes through a Flask API.',
  'classroom-html': 'Learning web interface featuring an authentication page, a dashboard, and JavaScript.',
  'cuaca-python': 'Python experiments for displaying and processing weather information.',
  'motosync-app': 'Android application for room touring, data synchronization, and Supabase integration.',
};
async function github(endpoint) {
  const headers = { 'User-Agent': 'readme-updater', Accept: 'application/vnd.github+json' };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`${API}${endpoint}`, { headers });
    if (res.ok) return res.json();
    if (res.status !== 429 && res.status < 500) {
      throw new Error(`${endpoint} -> ${res.status} ${await res.text()}`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
  throw new Error(`${endpoint} -> gave up after retries`);
}

const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const title = (name) => TITLES[name.toLowerCase()] || name;
const cleanupUrl = (url) => url.replace(/\/$/, '');

function technology(repo, languages) {
  const topics = (repo.topics || []).map((topic) => topic.charAt(0).toUpperCase() + topic.slice(1));
  const main = Object.entries(languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name);
  const stack = [...new Set([repo.language, ...main, ...topics].filter(Boolean))].slice(0, 3);
  return stack.join(', ') || '—';
}

function buildProjectsTable(entries) {
  const rows = entries.map(({ repo, languages }) => {
    const key = repo.name.toLowerCase();
    const description = DESCRIPTIONS[key] || repo.description || 'See the repository for details.';
    return `| [**${cell(title(repo.name))}**](https://github.com/${USERNAME}/${repo.name}) | ${cell(description)} | ${cell(technology(repo, languages))} |`;
  });

  return ['| Project | Description | Technology |', '|---|---|---|', ...rows].join('\n');
}

function buildLiveList(entries) {
  return entries
    .filter(({ repo }) => repo.homepage && !NO_DEMO.has(repo.name.toLowerCase()))
    .map(({ repo }) => {
      const icon = ICONS[repo.name.toLowerCase()] || '🔗';
      return `- ${icon} [${title(repo.name)}](${cleanupUrl(repo.homepage)})`;
    })
    .join('\n');
}

function replaceBetween(readme, startMarker, endMarker, body) {
  const start = readme.indexOf(startMarker);
  const end = readme.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`Missing markers ${startMarker} / ${endMarker} in README.md`);
  }
  return `${readme.slice(0, start + startMarker.length)}\n${body}\n${readme.slice(end)}`;
}

async function main() {
  const repos = await github(`/users/${USERNAME}/repos?per_page=100&sort=pushed`);
  const listed = repos
    .filter((repo) => !repo.fork && !repo.archived && !SKIP.has(repo.name.toLowerCase()))
    // Deployed projects first, then the most recently pushed ones.
    .sort((a, b) => {
      const demo = (repo) => (repo.homepage ? 0 : 1);
      return demo(a) - demo(b) || new Date(b.pushed_at) - new Date(a.pushed_at);
    });

  const entries = [];
  for (const repo of listed) {
    entries.push({ repo, languages: await github(`/repos/${USERNAME}/${repo.name}/languages`) });
  }

  const readme = fs.readFileSync(README, 'utf8');
  let updated = replaceBetween(readme, PROJECTS_START, PROJECTS_END, buildProjectsTable(entries));
  updated = replaceBetween(updated, LIVE_START, LIVE_END, buildLiveList(entries));

  if (updated === readme) {
    console.log('README.md is already up to date.');
    return;
  }

  fs.writeFileSync(README, updated, 'utf8');
  console.log('README.md updated.');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
