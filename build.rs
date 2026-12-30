use std::{
    collections::HashMap,
    env, fs,
    path::{Path, PathBuf},
};

/// Renders the site into `dist/`, the folder the content block serves:
/// `public/` as it is, `content/theme.css`, the landing page with the example
/// block's own files filled in, and each docs page wrapped in the docs chrome.
fn main() {
    println!("cargo:rerun-if-changed=content");
    println!("cargo:rerun-if-changed=public");
    println!("cargo:rerun-if-changed=examples/slugify/src");
    println!("cargo:rerun-if-changed=examples/slugify/tests");

    let root = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let content = root.join("content");
    let example = root.join("examples/slugify");
    let dist = root.join("dist");

    // Start empty: a page deleted from `content/` must not stay in `dist/`,
    // which a deploy uploads whole.
    if dist.exists() {
        fs::remove_dir_all(&dist).expect("clear dist/");
    }
    copy_dir_recursive(&root.join("public"), &dist);
    write(
        &dist.join("css/theme.css"),
        &read(&content.join("theme.css")),
    );

    // The example's source and fixtures, for the quick start's downloads.
    let example_out = dist.join("examples/slugify");
    copy_dir_recursive(&example.join("tests"), &example_out.join("tests"));
    let source = read(&example.join("src/lib.rs"));
    write(&example_out.join("lib.rs"), &source);

    let partials: HashMap<String, String> = fs::read_dir(content.join("_partials"))
        .expect("list content/_partials")
        .map(|entry| entry.expect("read content/_partials").path())
        .map(|path| {
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            (name, read(&path))
        })
        .collect();
    // Fills the partials every page shares, and the example's source.
    let fill = |page: &str| {
        page.replace("{{HEADER}}", &partials["header.html"])
            .replace("{{FOOTER}}", &partials["footer.html"])
            .replace("{{SLUGIFY_SOURCE}}", &highlight_ports(&source))
    };

    for name in ["index.html", "404.html"] {
        write(&dist.join(name), &fill(&read(&content.join(name))));
    }
    for page in collect_doc_pages(&content) {
        let html = assemble_doc_page(
            &read(&page),
            &partials["doc_head.html"],
            &partials["doc_foot.html"],
        );
        let rel = page.strip_prefix(&content).expect("a page of content/");
        write(&dist.join(rel), &fill(&html));
    }
}

fn read(path: &Path) -> String {
    fs::read_to_string(path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()))
}

fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().expect("a file in a folder")).expect("create a dist/ folder");
    fs::write(path, text).unwrap_or_else(|e| panic!("write {}: {e}", path.display()));
}

/// Rust source as HTML, its `Input` and `Output` types in the colours the
/// site gives a block's input and output.
fn highlight_ports(source: &str) -> String {
    source
        .trim_end()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace("Input", "<span class=\"in\">Input</span>")
        .replace("Output", "<span class=\"out\">Output</span>")
}

/// Recursively copy a directory, preserving structure.
fn copy_dir_recursive(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).expect("create a dist/ folder");
    for entry in fs::read_dir(src).unwrap_or_else(|e| panic!("list {}: {e}", src.display())) {
        let path = entry.expect("read a folder entry").path();
        let target = dst.join(path.file_name().expect("an entry has a name"));
        if path.is_dir() {
            copy_dir_recursive(&path, &target);
        } else {
            fs::copy(&path, &target).unwrap_or_else(|e| panic!("copy {}: {e}", path.display()));
        }
    }
}

/// Collect all doc page paths: content/docs.html + content/docs/*.html
fn collect_doc_pages(content_dir: &Path) -> Vec<PathBuf> {
    let mut pages = vec![];

    let docs_html = content_dir.join("docs.html");
    if docs_html.exists() {
        pages.push(docs_html);
    }

    let docs_dir = content_dir.join("docs");
    if docs_dir.exists() {
        if let Ok(entries) = fs::read_dir(&docs_dir) {
            let mut entries: Vec<_> = entries
                .filter_map(|e| e.ok())
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|ext| ext == "html"))
                .collect();
            entries.sort();
            pages.extend(entries);
        }
    }

    pages
}

/// Parse the `KEY: value` lines of the `<!-- ... -->` comment a page opens
/// with. Returns them and the body after the closing `-->`.
fn parse_front_matter(raw: &str) -> (HashMap<&str, &str>, &str) {
    let (front, body) = raw
        .trim_start()
        .strip_prefix("<!--")
        .and_then(|rest| rest.split_once("-->"))
        .expect("a docs page opens with its front matter");
    let meta = front
        .lines()
        .filter_map(|line| line.split_once(':'))
        .map(|(key, value)| (key.trim(), value.trim()))
        .collect();
    (meta, body)
}

/// Wrap a docs page in the docs chrome: its `TITLE`, and its sidebar link
/// (the `ACTIVE` name) marked as the current page.
fn assemble_doc_page(raw: &str, head: &str, foot: &str) -> String {
    let (meta, body) = parse_front_matter(raw);
    let active = format!("data-page=\"{}\"", meta["ACTIVE"]);
    assert!(head.contains(&active), "no sidebar link has {active}");
    let head = head
        .replace("{{TITLE}}", meta["TITLE"])
        .replace(&active, &format!("{active} aria-current=\"page\""));
    format!("{head}{body}{foot}")
}
