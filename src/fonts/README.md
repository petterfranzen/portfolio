Both typefaces are under the SIL Open Font License 1.1; their licences are beside them.

- **Tektur** Bold, for headings. Copyright 2023 The Tektur Project Authors (https://www.github.com/hyvyys/Tektur).
- **B612** Regular and Bold, for text. Copyright 2012 The B612 Project Authors (https://github.com/polarsys/b612).

The files are trimmed to the 112 characters the pages use: Basic Latin, å ä ö é and
their capitals, and × · – — ‘ ’ “ ” …. A new character needs a new trim
(`pyftsubset`, from fonttools). To change the heading face, replace the file and the
one `@font-face` named "Heading" in `src/style.css`.
