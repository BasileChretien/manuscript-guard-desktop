//! The documents a build made. The person opens one in the program Windows opens such a file with, or
//! sees it in its folder. Nothing else is opened: the window names the file, from what the engine says
//! it built, and a program of that name would be run.

use std::io::{Error, ErrorKind, Result as Done};
use std::path::{Path, PathBuf};

use engine_host::Fault;

/// How the files the engine builds end.
const ENDINGS: [&str; 2] = ["docx", "pdf"];

#[tauri::command(async)]
pub fn document_open(path: PathBuf) -> Result<(), Fault> {
    with(&path, |path| tauri_plugin_opener::open_path(path, None::<&str>))
}

#[tauri::command(async)]
pub fn document_show(path: PathBuf) -> Result<(), Fault> {
    with(&path, |path| tauri_plugin_opener::reveal_item_in_dir(path))
}

fn with<Why: ToString>(
    path: &Path,
    what: impl FnOnce(&Path) -> Result<(), Why>,
) -> Result<(), Fault> {
    let not_opened = |why: String| Fault::new("not-opened", Some(why));
    document(path).map_err(|why| not_opened(why.to_string()))?;
    what(path).map_err(|why| not_opened(why.to_string()))
}

/// Fails for what is no document, or is no longer there.
fn document(path: &Path) -> Done<()> {
    let ending = path.extension().unwrap_or_default();
    if !path.is_absolute() || !ENDINGS.iter().any(|one| ending.eq_ignore_ascii_case(one)) {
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
        let all = RefCell::new(Vec::new());
        let went = with(path, |path| {
            all.borrow_mut().push(path.to_path_buf());
            Ok::<_, String>(())
        });
        (went, all.into_inner())
    }

    #[test]
    fn a_word_file_and_a_pdf_are_opened() {
        let own = Own::new("both");
        for name in ["論文.docx", "manuscript.UNCHECKED.PDF"] {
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
        let others = ["run.exe", "macro.docm", "paper.docx.lnk", "docx", "page.html"];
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
    fn why_it_could_not_be_opened_is_told() {
        let own = Own::new("why");
        let fault = with(&own.file("one.docx"), |_| Err("no program opens it")).unwrap_err();
        assert_eq!(fault.quoted.as_deref(), Some("no program opens it"));
    }
}
