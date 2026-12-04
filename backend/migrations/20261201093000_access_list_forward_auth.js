import { migrate as logger } from "../logger.js";

const migrateName = "access_list_forward_auth";

/**
 * Migrate
 *
 * @param   {Object} knex
 * @returns {Promise}
 */
const up = (knex) => {
	logger.info(`[${migrateName}] Migrating Up...`);

	return knex.schema
		.alterTable("access_list", (table) => {
			// "basic" keeps the existing behaviour for every list that already exists
			table.string("auth_mode", 20).notNullable().defaultTo("basic");
			table.json("forward_auth").nullable();
		})
		.then(() => {
			logger.info(`[${migrateName}] access_list Table altered`);
		});
};

/**
 * Undo Migrate
 *
 * @param   {Object} knex
 * @returns {Promise}
 */
const down = (knex) => {
	logger.info(`[${migrateName}] Migrating Down...`);

	return knex.schema
		.alterTable("access_list", (table) => {
			table.dropColumn("auth_mode");
			table.dropColumn("forward_auth");
		})
		.then(() => {
			logger.info(`[${migrateName}] access_list Table altered`);
		});
};

export { up, down };
