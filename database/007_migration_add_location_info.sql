ALTER TABLE students
    ADD COLUMN country_code VARCHAR(2),
    ADD COLUMN region_code VARCHAR(3),
    ADD COLUMN city VARCHAR(50),
    ADD COLUMN postal_code VARCHAR(12);