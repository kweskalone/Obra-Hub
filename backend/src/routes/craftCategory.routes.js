const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listCraftCategories, createCategory, updateCategory } = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);
router.post('/', requireAuth, requireAdmin, createCategory);
router.patch('/:id', requireAuth, requireAdmin, updateCategory);

module.exports = router;
