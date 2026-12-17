const REFRESH_MS = 60 * 60 * 1000;
const MAX_AGE_MS = 72 * 60 * 60 * 1000;
const SEEN_KEY = 'naija-pulse-hour-seen-v1';
const ALERTS_KEY = 'naija-pulse-hour-alerts-v1';
const FEED_API_ORIGIN = location.hostname === 'murphy6666.github.io'
  ? 'https://naija-pulse-hour.murphyokuonghae53.workers.dev'
  : '';
const FEEDS = {
  technology: `${FEED_API_ORIGIN}/api/feed?topic=technology`,
  politics: `${FEED_API_ORIGIN}/api/feed?topic=politics`
};

const $ = (id) => document.getElementById(id);
const app = {
  stories: [],
  filter: 'all',
  lastChecked: 0,
  loading: false,
  questions: [],
  questionIndex: 0,
  score: 0,
  selectedAnswer: null,
  answered: false,
  finished: false,
  registration: null
};

function normaliseTitle(value) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function publisherSource(link) {
  try {
    const url = new URL(link);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    if (host === 'news.google.com') return 'News publisher';
    if (host === 'techcabal.com' || host === 'www.techcabal.com') return 'TechCabal';
    if (host === 'premiumtimesng.com' || host === 'www.premiumtimesng.com') return 'Premium Times';
  } catch (error) {
    return null;
  }
  return null;
}

function parseFeed(xmlText, category) {
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('The news feed returned invalid XML.');
  return [...xml.querySelectorAll('item')].map((item) => {
    const title = item.querySelector('title')?.textContent?.trim() || '';
    const link = item.querySelector('link')?.textContent?.trim() || '';
    const source = item.querySelector('source')?.textContent?.trim() || publisherSource(link);
    const publishedAt = Date.parse(item.querySelector('pubDate')?.textContent || '');
    if (!title || !source || !Number.isFinite(publishedAt)) return null;
    if (publishedAt > Date.now() + 5 * 60 * 1000 || Date.now() - publishedAt > MAX_AGE_MS) return null;
    return { id: `${category}:${link}`, category, title, link, source, publishedAt };
  }).filter(Boolean);
}

function getVisibleStories() {
  return app.stories.filter((story) => app.filter === 'all' || story.category === app.filter);
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(timestamp);
}

function relativeTime(timestamp) {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function renderStories() {
  const visible = getVisibleStories();
  const container = $('stories');
  container.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-card';
    empty.textContent = app.stories.length ? 'No fresh stories in this topic right now. Try another filter or refresh.' : 'No headlines are available yet. Try refreshing in a little while.';
    container.appendChild(empty);
    return;
  }
  visible.forEach((story) => {
    const card = document.createElement('article');
    card.className = 'story-card';
    const top = document.createElement('div');
    top.className = 'story-meta';
    const category = document.createElement('span');
    category.className = `story-tag ${story.category}`;
    category.textContent = story.category === 'technology' ? 'Technology' : 'Politics';
    const source = document.createElement('span');
    source.className = 'story-source';
    source.textContent = story.source;
    top.append(category, source);
    const title = document.createElement('h3');
    title.className = 'story-title';
    const link = document.createElement('a');
    link.href = story.link;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = story.title;
    title.appendChild(link);
    const bottom = document.createElement('div');
    bottom.className = 'story-bottom';
    const time = document.createElement('time');
    time.dateTime = new Date(story.publishedAt).toISOString();
    time.textContent = `${relativeTime(story.publishedAt)} · ${formatDate(story.publishedAt)}`;
    const read = document.createElement('span');
    read.className = 'read-hint';
    read.textContent = 'Read story ↗';
    bottom.append(time, read);
    card.append(top, title, bottom);
    container.appendChild(card);
  });
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildQuiz() {
  const stories = getVisibleStories();
  app.questions = [];
  app.questionIndex = 0;
  app.score = 0;
  app.selectedAnswer = null;
  app.answered = false;
  app.finished = false;
  if (stories.length >= 3) {
    app.questions = stories.slice(0, 3).map((target, index) => {
      const distractors = stories.filter((story) => story.id !== target.id && story.title !== target.title);
      const options = shuffle([target, ...shuffle(distractors).slice(0, 2)]);
      return { target, options, answer: options.findIndex((story) => story.id === target.id), index };
    });
  }
  renderQuiz();
  updateScore();
}

function renderQuiz() {
  const enough = app.questions.length === 3;
  $('quiz-empty').hidden = enough;
  $('quiz-card').hidden = !enough || app.finished;
  $('quiz-done').hidden = !enough || !app.finished;
  $('quiz-count').textContent = enough ? '3 quick rounds' : 'Waiting for stories';
  if (!enough) return;
  if (app.finished) {
    $('finish-title').textContent = app.score === 3 ? 'Perfect pulse.' : 'That’s the gist.';
    $('finish-text').textContent = `You matched ${app.score} of 3 publishers to their headlines. The feed can change as new stories arrive.`;
    return;
  }
  const question = app.questions[app.questionIndex];
  $('quiz-step').textContent = `Round ${String(app.questionIndex + 1).padStart(2, '0')} / 03`;
  $('question').textContent = `Which headline did ${question.target.source} publish?`;
  const choices = $('choices');
  choices.replaceChildren();
  question.options.forEach((story, index) => {
    const button = document.createElement('button');
    button.className = 'option';
    button.type = 'button';
    button.disabled = app.answered;
    const letter = document.createElement('span');
    letter.className = 'letter';
    letter.textContent = String.fromCharCode(65 + index);
    const label = document.createElement('span');
    label.textContent = story.title;
    button.append(letter, label);
    if (app.answered && index === question.answer) button.classList.add('correct');
    if (app.answered && index === app.selectedAnswer && index !== question.answer) button.classList.add('wrong');
    button.addEventListener('click', () => answerQuiz(index));
    choices.appendChild(button);
  });
  $('quiz-result').hidden = !app.answered;
  $('next').hidden = !app.answered;
  if (app.answered) {
    const correct = app.selectedAnswer === question.answer;
    $('result-title').textContent = correct ? '✓ You got it.' : 'The headline was option ' + String.fromCharCode(65 + question.answer) + '.';
    $('result-text').textContent = `Published by ${question.target.source} on ${formatDate(question.target.publishedAt)}.`;
    $('next').innerHTML = app.questionIndex === 2 ? 'See your recap <span aria-hidden="true">→</span>' : 'Next round <span aria-hidden="true">→</span>';
  }
}

function answerQuiz(index) {
  if (app.answered) return;
  app.selectedAnswer = index;
  app.answered = true;
  if (index === app.questions[app.questionIndex].answer) app.score++;
  updateScore();
  renderQuiz();
}

function updateScore() {
  $('score').textContent = app.score;
  const played = app.answered ? app.questionIndex + 1 : app.finished ? 3 : app.questionIndex;
  $('progress-copy').textContent = `${played} of 3 rounds played`;
  document.querySelectorAll('.progress i').forEach((bar, index) => bar.classList.toggle('done', index < played));
  renderShare();
}

function renderShare() {
  const url = location.href.split('#')[0];
  const text = `Naija Pulse Hour ✳\nHourly technology and politics headlines from Nigeria and Africa. Try the live pulse and quick quiz!\n${url}`;
  $('share-preview').textContent = text;
  $('share-link').href = 'https://wa.me/?text=' + encodeURIComponent(text);
}

function renderRefreshMeta() {
  if (!app.lastChecked) return;
  $('last-checked').textContent = `Last checked ${formatDate(app.lastChecked)}`;
  const remaining = Math.max(0, REFRESH_MS - (Date.now() - app.lastChecked));
  const minutes = Math.ceil(remaining / 60000);
  $('next-check').textContent = `Next check in about ${minutes} min`;
}

function renderAlertState() {
  const enabled = localStorage.getItem(ALERTS_KEY) === '1';
  const supported = 'Notification' in window && 'serviceWorker' in navigator;
  $('alerts-toggle').textContent = enabled ? 'Turn off alerts' : 'Turn on alerts';
  $('alerts-toggle').disabled = !supported;
  if (!supported) {
    $('alerts-state').textContent = 'This browser does not support page-based alerts.';
  } else if (Notification.permission === 'denied') {
    $('alerts-state').textContent = 'Notifications are blocked in this browser’s site settings.';
  } else if (enabled && Notification.permission === 'granted') {
    $('alerts-state').textContent = 'On. New-story checks run hourly while this page stays open.';
  } else {
    $('alerts-state').textContent = 'Alerts are off.';
  }
}

async function showNewStoryAlert(story) {
  if (localStorage.getItem(ALERTS_KEY) !== '1' || Notification.permission !== 'granted') return;
  try {
    const registration = app.registration || await navigator.serviceWorker.ready;
    await registration.showNotification('New Naija Pulse headline', {
      body: `${story.title} — ${story.source}`,
      icon: './icon.svg',
      badge: './icon.svg',
      tag: story.id,
      data: { url: story.link }
    });
  } catch (error) {
    $('alerts-state').textContent = 'The browser could not show a notification. Check its notification settings.';
  }
}

function parseSeenIds() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); }
  catch { return new Set(); }
}

async function refreshFeed({ notify = false } = {}) {
  if (app.loading) return;
  app.loading = true;
  $('refresh').disabled = true;
  $('feed-status').textContent = 'Checking for fresh headlines…';
  try {
    const responses = await Promise.all(Object.entries(FEEDS).map(async ([category, endpoint]) => {
      const response = await fetch(endpoint, { cache: 'no-store', headers: { Accept: 'application/rss+xml, application/xml, text/xml' } });
      if (!response.ok) throw new Error(`${category} feed returned ${response.status}`);
      return parseFeed(await response.text(), category);
    }));
    const deduped = new Map();
    responses.flat().forEach((story) => {
      const key = normaliseTitle(story.title);
      const existing = deduped.get(key);
      if (!existing || story.publishedAt > existing.publishedAt) deduped.set(key, story);
    });
    const nextStories = [...deduped.values()].sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 30);
    const previousIds = parseSeenIds();
    const newStories = previousIds.size ? nextStories.filter((story) => !previousIds.has(story.id)) : [];
    app.stories = nextStories;
    app.lastChecked = Date.now();
    localStorage.setItem(SEEN_KEY, JSON.stringify(nextStories.map((story) => story.id).slice(0, 80)));
    renderStories();
    buildQuiz();
    $('feed-live-status').textContent = 'Live hourly feed';
    $('feed-status').textContent = nextStories.length ? `${nextStories.length} fresh headlines · technology and politics` : 'No fresh headlines in the last 72 hours. Try again later.';
    if (notify && newStories.length) await showNewStoryAlert(newStories[0]);
  } catch (error) {
    console.error('Naija Pulse feed refresh failed:', error);
    $('feed-live-status').textContent = 'Feed temporarily unavailable';
    $('feed-status').textContent = app.stories.length ? 'Could not refresh just now; showing the headlines already loaded.' : 'The news feed could not be reached. Check your connection and try again.';
    if (!app.stories.length) {
      renderStories();
      buildQuiz();
    }
  } finally {
    app.loading = false;
    $('refresh').disabled = false;
    renderRefreshMeta();
  }
}

async function toggleAlerts() {
  if (localStorage.getItem(ALERTS_KEY) === '1') {
    localStorage.removeItem(ALERTS_KEY);
    renderAlertState();
    return;
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    renderAlertState();
    return;
  }
  try {
    app.registration = await navigator.serviceWorker.register('./sw.js');
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission === 'granted') {
      localStorage.setItem(ALERTS_KEY, '1');
      $('alerts-state').textContent = 'On. New-story checks run hourly while this page stays open.';
    } else if (permission === 'denied') {
      $('alerts-state').textContent = 'Notifications are blocked in this browser’s site settings.';
    } else {
      $('alerts-state').textContent = 'Permission was not granted, so alerts remain off.';
    }
  } catch (error) {
    $('alerts-state').textContent = 'Could not enable notifications in this browser.';
  }
  renderAlertState();
}

function setFilter(filter) {
  app.filter = filter;
  document.querySelectorAll('.filter').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.filter === filter)));
  renderStories();
  buildQuiz();
}

$('refresh').addEventListener('click', () => refreshFeed({ notify: true }));
$('alerts-toggle').addEventListener('click', toggleAlerts);
$('next').addEventListener('click', () => {
  if (app.questionIndex >= 2) app.finished = true;
  else {
    app.questionIndex++;
    app.answered = false;
    app.selectedAnswer = null;
  }
  renderQuiz();
  updateScore();
});
$('play-again').addEventListener('click', buildQuiz);
document.querySelectorAll('.filter').forEach((button) => button.addEventListener('click', () => setFilter(button.dataset.filter)));

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').then((registration) => { app.registration = registration; }).catch(() => {});
}
renderAlertState();
renderShare();
refreshFeed();
setInterval(() => refreshFeed({ notify: true }), REFRESH_MS);
setInterval(renderRefreshMeta, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && app.lastChecked && Date.now() - app.lastChecked > 15 * 60 * 1000) refreshFeed({ notify: true });
});
