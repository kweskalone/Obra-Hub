const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  listCraftCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);
router.post('/', requireAuth, requireAdmin, createCategory);
router.patch('/:id', requireAuth, requireAdmin, updateCategory);
router.delete('/:id', requireAuth, requireAdmin, deleteCategory);

module.exports = router;
