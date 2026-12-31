const express = require('express');
const router = express.Router();
const verifyApprovedAdmin = require('../middleware/verifyApprovedAdmin');
const userActivityController = require('../controllers/userActivityController');

/**
 * @swagger
 * /api/user-activity:
 *   get:
 *     summary: Get user activity
 *     description: Retrieve user records, activity statistics, and monthly activity.
 *     tags:
 *       - User Activity
 *     responses:
 *       200:
 *         description: User activity retrieved successfully
 *       500:
 *         description: Failed to retrieve user activity
 */
router.get('/user-activity', verifyApprovedAdmin, userActivityController.getUserActivity);

/**
 * @swagger
 * /api/user-activity/{userId}:
 *   get:
 *     summary: Get user activity details
 *     description: Retrieve detailed activity for a specific user, including their profile, listings, and claims.
 *     tags:
 *       - User Activity
 *     parameters:
 *       - name: userId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *         description: The ID of the user
 *     responses:
 *       200:
 *         description: User activity details retrieved successfully
 *       404:
 *         description: User not found
 *       500:
 *         description: Failed to retrieve user activity details
 */
router.get('/user-activity/:userId', verifyApprovedAdmin, userActivityController.getUserActivityDetails);

/**
 * @swagger
 * /api/restrict-user:
 *   patch:
 *     summary: Restrict user
 *     description: Restrict or unrestrict user access.
 *     tags:
 *       - User Activity
 *     parameters:
 *       - name: body
 *         in: body
 *         required: true
 *         schema:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *             status:
 *               type: string
 *               enum: ["restrict", "unrestrict"]
 *           example:
 *             id: "123"
 *             status: "restrict"
 *     responses:
 *       200:
 *         description: User restriction status updated successfully
 *       500:
 *         description: Failed to update user restriction status
 */
router.patch('/restrict-user', verifyApprovedAdmin, userActivityController.handleRestriction);

module.exports = router;