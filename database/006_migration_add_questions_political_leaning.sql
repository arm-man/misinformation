ALTER TABLE questions
ADD COLUMN political_leaning SMALLINT NOT NULL DEFAULT 0
    CHECK (political_leaning IN (-1, 0, 1));

COMMENT ON COLUMN questions.political_leaning IS
    'Political leaning: -1 = Blue, 0 = Neutral, 1 = Red';