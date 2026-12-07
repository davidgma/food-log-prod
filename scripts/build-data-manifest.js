// Official documentation for the technologies used in this script:
// - Node.js File System (fs): https://nodejs.org/api/fs.html
// - Node.js Path: https://nodejs.org/api/path.html
// - Node.js Fetch API: https://nodejs.org/api/globals.html#fetch
// - ES Modules & fileURLToPath: https://nodejs.org/api/url.html#urlfileurltopathurl-options

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const REMOTE_BASE_URL = 'https://filedn.com/l8l3tmJlFBQbibudQ3R2XYu/food-data/';

// Expected file suffixes for food log data hosted on pCloud.
// Note: detail.pdf takes priority over detail.html at render time, while
// groceries o.html takes priority over groceries o.pdf.
const CANDIDATE_SUFFIXES = [
  'summary.txt',
  'detail.pdf',
  'detail.html',
  'detail.htm',
  'groceries o.html',
  'groceries o.pdf',
  'groceries w.pdf',
  'groceries w.html',
  'groceries w - converted.html',
  'nutrition.pdf',
  'groceries f.png',
  'groceries f.jpg',
  'food.png',
  'food.jpg',
  'food.jpeg',
];

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) FoodLogFetcher/1.0',
  'Accept': '*/*',
};

/**
 * Fetches a URL with simple linear backoff retries so transient network hiccups
 * during GitHub Actions runs do not silently drop valid files.
 */
async function fetchWithRetry(url, options = {}, retries = 2) {
  const mergedOptions = {
    ...options,
    headers: { ...FETCH_HEADERS, ...(options.headers || {}) },
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, mergedOptions);
      return res;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    }
  }
}

async function buildManifest() {
  console.log('Building food log data manifest from pCloud data files...');

  const fileSet = new Set();
  const dateSet = new Set();
  // Keep previously cached summaries as a fallback in case of transient fetch failures
  let existingSummaries = {};

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const publicDir = path.join(__dirname, '..', 'public');
  const manifestPath = path.join(publicDir, 'data-manifest.json');

  // 1. Seed from existing data-manifest.json if available.
  // Older manifests could contain phantom "yyyymmdd summary.txt" entries for
  // grocery-only dates, so only seed a summary.txt entry if its text was actually cached.
  if (fs.existsSync(manifestPath)) {
    try {
      const existingManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      existingSummaries = existingManifest.summaries || {};

      if (Array.isArray(existingManifest.sortedDates)) {
        existingManifest.sortedDates.forEach((d) => dateSet.add(d));
      }
      if (Array.isArray(existingManifest.allFiles)) {
        existingManifest.allFiles.forEach((f) => {
          // Filter out index.html, CNAME, or unexpected non-data files
          if (f === 'index.html' || f === 'CNAME' || f.endsWith('.svg')) {
            return;
          }
          const summaryMatch = f.match(/^(\d{8})\s+summary\.txt$/i);
          if (summaryMatch) {
            const summaryDate = summaryMatch[1];
            // Only carry over summary.txt if we previously fetched real text for it
            if (existingSummaries[summaryDate] && existingSummaries[summaryDate].length > 0) {
              fileSet.add(f);
            }
            return;
          }
          fileSet.add(f);
        });
      }
      console.log(`Loaded ${dateSet.size} seed dates and ${fileSet.size} seed files from existing manifest.`);
    } catch (err) {
      console.warn('Could not read existing data-manifest.json seed:', err);
    }
  }

  // 2. Generate candidate date list (past 180 days up to +3 days in future, plus any known seed dates)
  const candidateDates = Array.from(dateSet);
  const today = new Date();

  for (let i = 3; i >= -180; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const yyyymmdd =
      d.getFullYear().toString() +
      String(d.getMonth() + 1).padStart(2, '0') +
      String(d.getDate()).padStart(2, '0');
    if (!candidateDates.includes(yyyymmdd)) {
      candidateDates.push(yyyymmdd);
    }
  }

  // Sort candidate dates descending
  candidateDates.sort((a, b) => b.localeCompare(a));

  console.log(`Probing pCloud for data files across ${candidateDates.length} candidate dates...`);

  // Store fetched summary texts keyed by YYYYMMDD
  const summaries = {};

  // 3. Batched probing of candidate dates for expected data files.
  // Only files that actually return an HTTP 2xx response are added to fileSet.
  const BATCH_SIZE = 5;
  for (let i = 0; i < candidateDates.length; i += BATCH_SIZE) {
    const batch = candidateDates.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (date) => {
        await Promise.all(
          CANDIDATE_SUFFIXES.map(async (suffix) => {
            const fn = `${date} ${suffix}`;
            if (fileSet.has(fn)) {
              dateSet.add(date);
              return;
            }
            try {
              const res = await fetchWithRetry(REMOTE_BASE_URL + encodeURIComponent(fn), { method: 'GET' });
              if (res.ok) {
                if (suffix === 'summary.txt') {
                  // Read summary text right away so we don't have to fetch it a second time
                  let text = await res.text();
                  if (text && text.startsWith('data:')) {
                    const commaIdx = text.indexOf(',');
                    if (commaIdx !== -1) {
                      try {
                        text = Buffer.from(text.substring(commaIdx + 1), 'base64').toString('utf-8');
                      } catch (e) {}
                    }
                  }
                  if (text && text.length > 0) {
                    summaries[date] = text;
                    fileSet.add(fn);
                    dateSet.add(date);
                  }
                } else {
                  fileSet.add(fn);
                  dateSet.add(date);
                }
              }
            } catch (e) {}
          })
        );
      })
    );
  }

  // 4. Fetch overview.md
  let overviewMarkdown = '# The Theory\nNo theory overview found.';
  try {
    const ovRes = await fetchWithRetry(REMOTE_BASE_URL + 'overview.md');
    if (ovRes.ok) {
      overviewMarkdown = await ovRes.text();
      if (overviewMarkdown.startsWith('data:')) {
        const commaIdx = overviewMarkdown.indexOf(',');
        if (commaIdx !== -1) {
          try {
            overviewMarkdown = Buffer.from(overviewMarkdown.substring(commaIdx + 1), 'base64').toString('utf-8');
          } catch (e) {}
        }
      }
      console.log('Successfully fetched overview.md (length:', overviewMarkdown.length, ')');
    }
  } catch (err) {
    console.warn('Could not fetch overview.md:', err);
  }

  // 5. Refresh summary texts for seeded dates that were not already fetched in Step 3.
  // Fetch in small batches so pCloud does not rate-limit burst connections.
  const datesNeedingSummaryFetch = Array.from(fileSet)
    .map((f) => {
      const m = f.match(/^(\d{8})\s+summary\.txt$/i);
      return m && !summaries[m[1]] ? { date: m[1], fileName: f } : null;
    })
    .filter(Boolean);

  console.log(`Refreshing ${datesNeedingSummaryFetch.length} seeded summary text files in batches...`);

  for (let i = 0; i < datesNeedingSummaryFetch.length; i += BATCH_SIZE) {
    const batch = datesNeedingSummaryFetch.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ date, fileName }) => {
        const summaryUrl = REMOTE_BASE_URL + encodeURIComponent(fileName);
        try {
          const res = await fetchWithRetry(summaryUrl);
          if (res.ok) {
            let text = await res.text();
            if (text && text.startsWith('data:')) {
              const commaIdx = text.indexOf(',');
              if (commaIdx !== -1) {
                try {
                  text = Buffer.from(text.substring(commaIdx + 1), 'base64').toString('utf-8');
                } catch (e) {}
              }
            }
            if (text && text.length > 0) {
              summaries[date] = text;
            } else {
              fileSet.delete(fileName);
            }
          } else if (res.status === 404) {
            // File no longer exists on pCloud: prune it from fileSet
            fileSet.delete(fileName);
          } else if (existingSummaries[date]) {
            // Preserve previously cached summary on non-404 transient HTTP errors
            summaries[date] = existingSummaries[date];
          }
        } catch (err) {
          if (existingSummaries[date]) {
            summaries[date] = existingSummaries[date];
          }
        }
      })
    );
  }

  // Derive the final file list and valid date list strictly from real discovered files
  const allFiles = Array.from(fileSet).filter((f) => f !== 'index.html' && f !== 'CNAME' && !f.endsWith('.svg'));
  const activeDates = new Set();
  allFiles.forEach((f) => {
    const m = f.match(/^(\d{8})\s+/);
    if (m) activeDates.add(m[1]);
  });
  const sortedDates = Array.from(activeDates).sort((a, b) => b.localeCompare(a));

  console.log(`Probing completed: ${sortedDates.length} dates and ${allFiles.length} files found.`);
  console.log('Latest 5 dates:', sortedDates.slice(0, 5));
  console.log(`Successfully fetched ${Object.keys(summaries).length} summary files.`);

  const manifest = {
    lastUpdated: new Date().toISOString(),
    hasOverview: overviewMarkdown.length > 50,
    overviewMarkdown,
    sortedDates,
    allFiles,
    summaries,
  };

  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`Wrote manifest to ${manifestPath} (${(fs.statSync(manifestPath).size / 1024).toFixed(1)} KB)`);
}

buildManifest().catch((err) => {
  console.error('Error building manifest:', err);
});
