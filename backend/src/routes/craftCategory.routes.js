const express = require('express');
const { listCraftCategories } = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);

module.exports = router;
