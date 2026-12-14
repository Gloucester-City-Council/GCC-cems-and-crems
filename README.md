# GCC-cems-and-crems
Bereavement services website


Gloucester Bereavement Services (crematorium and cemeteries) website. It is a static site with no build step.

## Running it locally

    python3 -m http.server 8000

Then open http://localhost:8000.

## What is where

| Path | Contents |
| --- | --- |
| `index.html` | Page layout, styles and the content of every page |
| `img/` | Photos and logo |
| `forms/` | Downloadable forms and documents |
| `fonts/` | Web fonts |
| `js/` | React 18.3.1 and the page runtime |

The files were unpacked from a single-file offline export of the design. Maps load from Google, so they need an internet connection.
