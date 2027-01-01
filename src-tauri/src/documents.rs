//! The files a build made, and the figures of a paper. The person opens one in the program Windows opens
//! such a file with, or sees it in its folder, as they see a page the engine wrote. Nothing else is opened:
//! the window names the file, from what the engine says of the paper, and a program of that name would be run.

use std::io::{Error, ErrorKind, Result as Done};
use std::path::{Path, PathBuf};

use engine_host::Fault;

/// How the files end that are opened. An SVG is none: it can hold a script, and the window draws it.
const OPENED: &[&str] = &["docx", "pdf", "png", "jpg", "jpeg", "webp", "tif", "tiff"];
/// How the files end that are shown in their folder.
const SHOWN: &[&str] =
    &["docx", "pdf", "html", "svg", "png", "jpg", "jpeg", "webp", "tif", "tiff", "eps"];

#[tauri::command(async)]
pub fn document_open(path: PathBuf) -> Result<(), Fault> {
    with(&path, OPENED, |path| tauri_plugin_opener::open_path(path, None::<&str>))
}

#[tauri::command(async)]
pub fn document_show(path: PathBuf) -> Result<(), Fault> {
    with(&path, SHOWN, |path| tauri_plugin_opener::reveal_item_in_dir(path))
}

fn with<Why: ToString>(
    path: &Path,
    endings: &[&str],
    what: impl FnOnce(&Path) -> Result<(), Why>,
) -> Result<(), Fault> {
    let not_opened = |why: String| Fault::new("not-opened", Some(why));
    file(path, endings).map_err(|why| not_opened(why.to_string()))?;
    what(path).map_err(|why| not_opened(why.to_string()))
}

/// Fails for what is no such file, or is no longer there.
fn file(path: &Path, endings: &[&str]) -> Done<()> {
    let ending = path.extension().unwrap_or_default();
    if !path.is_absolute() || !endings.iter().any(|one| ending.eq_ignore_ascii_case(one)) {
        return Err(Error::from(ErrorKind::InvalidInput));
    }
    if path.metadata()?.is_file() { Ok(()) } else { Err(Error::from(ErrorKind::IsADirectory)) }
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::cell::RefCell;
    use std::fs;

    use super::*;

    /// A folder of the test's own, removed with it.
    struct Own(PathBuf);

    impl Own {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("mg-documents-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&folder);
            fs::create_dir(&folder).unwrap();
            Self(folder)
        }

        fn file(&self, name: &str) -> PathBuf {
            let path = self.0.join(name);
            fs::write(&path, "").unwrap();
            path
        }
    }

    impl Drop for Own {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Whether it would be opened, and which.
    fn opened(path: &Path) -> (Result<(), Fault>, Vec<PathBuf>) {
        used(path, OPENED)
    }

    fn used(path: &Path, endings: &[&str]) -> (Result<(), Fault>, Vec<PathBuf>) {
        let all = RefCell::new(Vec::new());
        let went = with(path, endings, |path| {
            all.borrow_mut().push(path.to_path_buf());
            Ok::<_, String>(())
        });
        (went, all.into_inner())
    }

    #[test]
    fn a_word_file_a_pdf_and_a_picture_are_opened() {
        let own = Own::new("both");
        for name in ["論文.docx", "manuscript.UNCHECKED.PDF", "ages.tif", "ages.PNG"] {
            let path = own.file(name);
            let (went, all) = opened(&path);
            assert!(went.is_ok());
            assert_eq!(all, [path]);
        }
    }

    #[test]
    fn nothing_else_is() {
        let own = Own::new("else");
        let folder = own.0.join("folder.docx");
        fs::create_dir(&folder).unwrap();
        let others = ["run.exe", "macro.docm", "paper.docx.lnk", "docx", "page.html", "ages.svg"];
        let mut paths = others.map(|name| own.file(name)).to_vec();
        paths.extend([folder, own.0.join("gone.docx"), "paper.docx".into(), PathBuf::new()]);
        for path in paths {
            let (went, all) = opened(&path);
            let fault = went.unwrap_err();
            assert_eq!(fault.code, "not-opened", "{}", path.display());
            assert!(fault.quoted.is_some_and(|why| !why.is_empty()));
            assert!(all.is_empty(), "{}", path.display());
        }
    }

    #[test]
    fn a_page_is_shown_in_its_folder_and_a_program_is_not() {
        let own = Own::new("page");
        // And a picture that is not opened, or that no program here may open.
        for name in ["code-links.html", "ages.svg", "ages.EPS"] {
            let page = own.file(name);
            let (went, all) = used(&page, SHOWN);
            assert!(went.is_ok());
            assert_eq!(all, [page]);
        }
        let (went, all) = used(&own.file("run.exe"), SHOWN);
        assert_eq!(went.unwrap_err().code, "not-opened");
        assert!(all.is_empty());
    }

    #[test]
    fn why_it_could_not_be_opened_is_told() {
        let own = Own::new("why");
        let fault =
            with(&own.file("one.docx"), OPENED, |_| Err("no program opens it")).unwrap_err();
        assert_eq!(fault.quoted.as_deref(), Some("no program opens it"));
    }
}
