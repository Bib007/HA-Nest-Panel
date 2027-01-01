"""Shared language preference; the path always selects a bundled template."""
LANGUAGES = ("en", "da")


def html_asset(root, name, lang):
    if lang == "en" and name.endswith(".html"):
        return (root / (name[:-5] + ".en.html")).read_bytes()
    return (root / name).read_bytes()
