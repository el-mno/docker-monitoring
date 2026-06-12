const express = require('express');
const { z } = require('zod');

const router = express.Router();

const itemSchema = z
  .object({
    name: z.string().trim().min(1, 'name must not be empty').max(100, 'name must be at most 100 characters'),
    quantity: z.number().int('quantity must be an integer').min(0, 'quantity must not be negative').default(1),
  })
  .strict();

const idSchema = z.coerce.number().int().positive();

// In-memory store keeps the demo self-contained; a real service would swap
// this for a repository backed by a database.
let items = [];
let nextId = 1;

function resetStore() {
  items = [];
  nextId = 1;
}

router.get('/', (req, res) => {
  res.json({ items });
});

router.get('/:id', (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'id must be a positive integer' });
  }

  const item = items.find((candidate) => candidate.id === parsedId.data);
  if (!item) {
    return res.status(404).json({ error: `item ${parsedId.data} not found` });
  }

  res.json({ item });
});

router.post('/', (req, res) => {
  const parsed = itemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'invalid request body',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(root)',
        message: issue.message,
      })),
    });
  }

  const item = { id: nextId, ...parsed.data };
  nextId += 1;
  items.push(item);

  res.status(201).json({ item });
});

router.delete('/:id', (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'id must be a positive integer' });
  }

  const index = items.findIndex((candidate) => candidate.id === parsedId.data);
  if (index === -1) {
    return res.status(404).json({ error: `item ${parsedId.data} not found` });
  }

  items.splice(index, 1);
  res.status(204).end();
});

module.exports = { router, resetStore };
