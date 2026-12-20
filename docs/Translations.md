# Spanish and Polish

The Spanish and Polish pages are drafts. They stay out of the site until a fluent speaker has reviewed them.

## Turning a language on

Each language has one switch in `hugo.toml`. To publish Spanish, set `disabled = false` under `[languages.es]`. For Polish, do the same under `[languages.pl]`. They are independent.

While a language is off, the build creates no pages in it and no links to it.

To look at the drafts on your own computer without changing the switch:

```shell
HUGO_LANGUAGES_ES_DISABLED=false HUGO_LANGUAGES_PL_DISABLED=false npm run build
```

## Where the text is

- Page text: the `.es.md` and `.pl.md` files next to each English page in `content/`.
- Menus, buttons and other short text: `i18n/es.toml` and `i18n/pl.toml`.
- The prompt that English pages show when a visitor's browser prefers Spanish or Polish: `available_prompt` in `hugo.toml`.

When you change English text, change the same text in the other two languages.

Pages without a translation, such as the audio tour, stay in English. The Spanish and Polish menus link to the English page and say that it is in English.
