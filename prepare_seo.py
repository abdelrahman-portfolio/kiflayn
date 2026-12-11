"""Set the public URLs that search engines and social previews use."""

import argparse
import ipaddress
import re
from html import escape
from pathlib import Path
from stat import S_IMODE
from tempfile import TemporaryDirectory
from urllib.parse import quote, unquote, urlsplit, urlunsplit
from xml.sax.saxutils import escape as escape_xml


SITE_DIR = Path(__file__).resolve().parent
URL_MARKER = "<!-- Public SEO URLs are added here by prepare_seo.py. -->"
BLOCK_START = "<!-- Begin generated public SEO URLs. -->"
BLOCK_END = "<!-- End generated public SEO URLs. -->"
PAGES = (
    ("index.html", "", "assets/khadija-hero.webp"),
    ("niqab-altaam.html", "niqab-altaam.html", "assets/niqab-eating.webp"),
    ("cuffs.html", "cuffs.html", "assets/logo-brown.png"),
    ("gloves.html", "gloves.html", "assets/logo-brown.png"),
    ("faq.html", "faq.html", "assets/niqab-eating.webp"),
)


def public_host(host):
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        try:
            domain = host.encode("idna").decode("ascii").removesuffix(".")
        except UnicodeError as error:
            raise ValueError("Enter a valid public domain name.") from error

        labels = domain.split(".")
        if (
            len(domain) > 253
            or len(labels) < 2
            or not labels[-1][:1].isalpha()
            or labels[-1] in {"localhost", "local", "internal", "test", "invalid", "example"}
            or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)
        ):
            raise ValueError("Enter a valid public domain name.")
        return domain

    if not address.is_global or address.is_multicast:
        raise ValueError("Enter a public address.")
    return f"[{address}]" if address.version == 6 else str(address)


def normalize_base(value):
    if any(character.isspace() or ord(character) < 32 or ord(character) == 127 for character in value):
        raise ValueError("The site URL cannot contain spaces or control characters.")
    if any(character in value for character in "?#\\"):
        raise ValueError("Use the site URL without a query, fragment, or backslash.")

    parts = urlsplit(value)
    if parts.scheme != "https" or not parts.hostname or parts.username is not None:
        raise ValueError("Enter a public HTTPS site URL without credentials.")
    port = parts.port
    if parts.netloc.endswith(":") or port == 0:
        raise ValueError("Enter a valid HTTPS port.")
    if "[" in parts.netloc and not re.fullmatch(r"\[[0-9a-fA-F:.]+\](?::[0-9]+)?", parts.netloc):
        raise ValueError("Enter a valid public IPv6 address.")
    host = public_host(parts.hostname)
    if port not in (None, 443):
        host = f"{host}:{port}"

    path = parts.path
    if "//" in path or re.search(r"%(?![0-9a-fA-F]{2})", path):
        raise ValueError("Enter a valid subdirectory path.")
    for segment in path.split("/"):
        decoded = unquote(segment, errors="strict")
        if decoded in (".", "..") or any(
            character in "/\\" or ord(character) < 32 or ord(character) == 127
            for character in decoded
        ):
            raise ValueError("Use a subdirectory path without traversal or encoded separators.")

    path = quote(path.rstrip("/") + "/", safe="/%!$&'()*+,-.:;=@_~")
    return urlunsplit(("https", host, path, "", ""))


def update_html(path, page_url, image_url):
    lines = path.read_bytes().decode("utf-8").splitlines(keepends=True)
    marker_positions = [index for index, line in enumerate(lines) if line.strip() == URL_MARKER]
    if len(marker_positions) != 1:
        raise ValueError(f"Expected one public SEO marker in {path.relative_to(SITE_DIR)}.")

    start = marker_positions[0] + 1
    stop = start
    boundaries = [
        (index, line.strip())
        for index, line in enumerate(lines)
        if line.strip() in (BLOCK_START, BLOCK_END)
    ]
    if boundaries:
        if len(boundaries) != 2 or boundaries[0] != (start, BLOCK_START) or boundaries[1][1] != BLOCK_END:
            raise ValueError(f"Invalid generated SEO block in {path.relative_to(SITE_DIR)}.")
        stop = boundaries[1][0] + 1

    marker = lines[start - 1]
    indent = marker[: len(marker) - len(marker.lstrip())]
    newline = "\r\n" if marker.endswith("\r\n") else "\n"
    if not marker.endswith("\n"):
        lines[start - 1] += newline

    page_url = escape(page_url, quote=True)
    image_url = escape(image_url, quote=True)
    block = (
        BLOCK_START,
        f'<link rel="canonical" href="{page_url}">',
        f'<meta property="og:url" content="{page_url}">',
        f'<meta property="og:image" content="{image_url}">',
        f'<meta name="twitter:image" content="{image_url}">',
        BLOCK_END,
    )
    lines[start:stop] = [indent + line + newline for line in block]
    return "".join(lines).encode("utf-8")


def prepare_seo(base_url):
    base = normalize_base(base_url)
    changes = {}
    sitemap_entries = []
    for filename, route, image in PAGES:
        page_url = base + route
        path = SITE_DIR / filename
        changes[path] = update_html(path, page_url, base + image)
        sitemap_entries.append(f"  <url><loc>{escape_xml(page_url)}</loc></url>")

    sitemap = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        *sitemap_entries,
        "</urlset>",
    ]
    changes[SITE_DIR / "sitemap.xml"] = ("\n".join(sitemap) + "\n").encode("utf-8")
    changes[SITE_DIR / "robots.txt"] = f"User-agent: *\nAllow: /\nSitemap: {base}sitemap.xml\n".encode("utf-8")

    changes = {
        path: content
        for path, content in changes.items()
        if not path.is_file() or path.read_bytes() != content
    }
    if not changes:
        return base

    with TemporaryDirectory(prefix=".seo-", dir=SITE_DIR) as temp_dir:
        staged = []
        for index, (path, content) in enumerate(changes.items()):
            temporary = Path(temp_dir) / str(index)
            temporary.write_bytes(content)
            if path.is_file():
                temporary.chmod(S_IMODE(path.stat().st_mode))
            staged.append((temporary, path))
        for temporary, path in staged:
            temporary.replace(path)
    return base


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url", help="Public HTTPS URL for the site root, including a subdirectory if used")
    arguments = parser.parse_args()
    try:
        prepared_base = prepare_seo(arguments.base_url)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(f"SEO URLs prepared for {prepared_base}")
