# Contributing

- Did you find a bug or problem with the website?
  - Open an issue at https://github.com/Dunning-Read-Natural-Area-PAC/dunningnatural.org/issues
- Do you want to fix small issues with the content?
  - You can contribute changes to this repository using [Github Pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests).
- Do you intend to add a whole new page, or make other substantial changes?
  - Thanks! But first, please open [an issue](https://github.com/Dunning-Read-Natural-Area-PAC/dunningnatural.org/issues) so that the PAC Communications Committee can review the suggested change. We'll take a look and get back to you!

## Checks on pull requests

The `lint` workflow checks the Terraform, Python, shell and GitHub workflow files on every pull request. It doesn't check page content, templates or JavaScript.

You can also run the same checks on your own machine. This is optional, and not worth setting up if you only edit content. You'll need [pre-commit](https://pre-commit.com/#install), plus Terraform (see `.tool-versions`) if you change anything in `deployment/`.

```sh
pre-commit run --all-files  # run every check once
pre-commit install          # optional: check changed files on each commit
```

`pre-commit uninstall` turns the commit check off again. The checks and their versions are listed in `.pre-commit-config.yaml`.

## Tools & frameworks used in this project

### Hugo

https://gohugo.io/ is an open-source static site generator, that allows templating content more easily.

See the [documentation](https://gohugo.io/documentation/) if you're new to it.

### Tailwind CSS

https://tailwindcss.com/ is a utility-first CSS framework. See [their documentation](https://tailwindcss.com/docs/utility-first).

### Terraform

Knowledge of Terraform isn't necessary if you're just looking to work on the content of the site. 

### Google Forms & Calendar

As we're using a static site, the form on the "Contact" was replaced with a Google Form and the Events page now embeds a Google Calendar.
