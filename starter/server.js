// Brew Board: vote for your favourite coffees. Counts update without reloading, and a leaderboard
// shows the top picks. Start it with "npm run dev", then open http://localhost:3000

const path = require('node:path');
const express = require('express');
const { createStore } = require('./store');

const app = express();
const PORT = process.env.PORT || 3000;
const coffees = createStore(path.join(__dirname, 'data', 'coffees.json'), require('./data/coffees.seed.json'));
const votes = createStore(path.join(__dirname, 'data', 'votes.json'), []);   // who voted for what

// Each browser makes up a random voter id and sends it in this header with every request.
const VOTER_ID = /^[A-Za-z0-9-]{8,64}$/;

app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// The voter id from the request, or null when it is missing or odd-looking.
function voterOf(req) {
  const id = req.get('X-Voter-Id') || '';
  return VOTER_ID.test(id) ? id : null;
}

// GET /api/coffees: every coffee with its vote count, and myVote: true for the ones this voter
// has voted for (done).
app.get('/api/coffees', (req, res) => {
  const voter = voterOf(req);
  const mine = new Set(votes.all().filter((v) => v.voterId === voter).map((v) => v.coffeeId));
  res.json(coffees.all().map((c) => ({ ...c, myVote: mine.has(c.id) })));
});

// POST /api/coffees/:id/vote: one vote from this voter for this coffee.
app.post('/api/coffees/:id/vote', (req, res) => {
  const voter = voterOf(req);
  if (!voter) {
    return res.status(400).json({ error: 'Missing or invalid X-Voter-Id header.' });
  }

  const coffeeId = Number(req.params.id);
  if (!Number.isInteger(coffeeId)) {
    return res.status(404).json({ error: 'Coffee not found.' });
  }

  const coffeeList = coffees.all();
  const coffee = coffeeList.find((c) => c.id === coffeeId);
  if (!coffee) {
    return res.status(404).json({ error: 'Coffee not found.' });
  }

  const voteList = votes.all();
  const alreadyVoted = voteList.some((v) => v.coffeeId === coffeeId && v.voterId === voter);
  if (alreadyVoted) {
    return res.status(409).json({ error: 'You have already voted for this coffee.' });
  }

  coffee.votes += 1;
  coffees.save(coffeeList);

  voteList.push({
    coffeeId,
    voterId: voter,
    at: new Date().toISOString(),
  });
  votes.save(voteList);

  return res.status(200).json({
    id: coffee.id,
    votes: coffee.votes,
    myVote: true,
  });
});

// GET /api/leaderboard?limit=5: the most-voted coffees.
app.get('/api/leaderboard', (req, res) => {
  const rawLimit = req.query.limit;
  let limit = 5;

  if (rawLimit !== undefined) {
    if (!/^\d+$/.test(String(rawLimit))) {
      return res.status(400).json({ error: 'limit must be a whole number between 1 and 12.' });
    }
    limit = Number(rawLimit);
    if (limit < 1 || limit > 12) {
      return res.status(400).json({ error: 'limit must be a whole number between 1 and 12.' });
    }
  }

  const sorted = [...coffees.all()].sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes;
    return a.name.localeCompare(b.name);
  });

  let rank = 0;
  const rows = sorted.slice(0, limit).map((coffee, idx) => {
    if (idx === 0 || coffee.votes !== sorted[idx - 1].votes) {
      rank = idx + 1;
    }
    return {
      rank,
      id: coffee.id,
      name: coffee.name,
      votes: coffee.votes,
    };
  });

  return res.json(rows);
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'There is no API route at this address.' });
});

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
});

app.listen(PORT, () => {
  console.log(`Brew Board is running at http://localhost:${PORT}`);
});