package com.cargoflow.orderservice.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

@Configuration
public class LegacySchemaCleanup {

    private static final Logger log = LoggerFactory.getLogger(LegacySchemaCleanup.class);

    @Bean
    public CommandLineRunner dropLegacyLocationColumns(JdbcTemplate jdbcTemplate) {
        return args -> {
            dropIfExists(jdbcTemplate, "destination");
            dropIfExists(jdbcTemplate, "origin");
        };
    }

    private void dropIfExists(JdbcTemplate jdbcTemplate, String column) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.COLUMNS " +
                        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cargo_orders' AND COLUMN_NAME = ?",
                Integer.class,
                column);
        if (count != null && count > 0) {
            jdbcTemplate.execute("ALTER TABLE cargo_orders DROP COLUMN " + column);
            log.info("Dropped legacy column '{}' from cargo_orders", column);
        }
    }
}