//! A figure of the paper that is open, for the page on which a person looks at it. The window names the
//! file from the project's folder, as the engine gives it, and is given what is in it. Only pictures that
//! the window draws are read, and none outside that folder.

use std::io::{Error, ErrorKind, Result as Done};
use std::path::{Component, Path, PathBuf};

use engine_host::Fault;
use tauri::ipc::Response;

/// How the pictures end that are read (`DRAWN` in `src/send/pictures.ts`).
const DRAWN: &[&str] = &["svg", "png", "jpg", "jpeg", "webp"];

#[tauri::command(async)]
pub fn picture_read(project: PathBuf, file: PathBuf) -> Result<Response, Fault> {
    read(&project, &file)
        .map(Response::new)
        .map_err(|why| Fault::new("not-read", Some(why.to_string())))
}

fn read(project: &Path, file: &Path) -> Done<Vec<u8>> {
    let ending = file.extension().unwrap_or_default();
    let is_drawn = DRAWN.iter().any(|one| ending.eq_ignore_ascii_case(one));
    let is_inside = file.components().all(|one| matches!(one, Component::Normal(_)));
    if !project.is_absolute() || !is_drawn || !is_inside {
        return Err(Error::from(ErrorKind::InvalidInput));
    }
    std::fs::read(project.join(file))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use std::fs;

    use tempfile::tempdir;

    use super::*;

    #[test]
    fn a_picture_of_the_project_is_read_as_it_is() {
        let own = tempdir().unwrap();
        fs::create_dir(own.path().join("図")).unwrap();
        for name in ["図/ages.svg", "one.PNG", "two.jpeg"] {
            fs::write(own.path().join(name), [0, 159, 146, 150]).unwrap();
            assert_eq!(read(own.path(), Path::new(name)).unwrap(), [0, 159, 146, 150]);
        }
    }

    #[test]
    fn nothing_else_is() {
        let own = tempdir().unwrap();
        let project = own.path().join("paper");
        fs::create_dir(&project).unwrap();
        let outside = own.path().join("outside.png");
        for path in [&outside, &project.join("data.csv"), &project.join("one.png")] {
            fs::write(path, "1").unwrap();
        }
        let refused = |project: &Path, file: &Path| read(project, file).unwrap_err().kind();
        let whole = outside.to_str().unwrap();
        for file in ["data.csv", "../outside.png", whole, "/one.png", "C:one.png", "png", ""] {
            assert_eq!(refused(&project, Path::new(file)), ErrorKind::InvalidInput, "{file}");
        }
        assert_eq!(refused(Path::new("paper"), Path::new("one.png")), ErrorKind::InvalidInput);
        assert_eq!(refused(&project, Path::new("gone.png")), ErrorKind::NotFound);
    }
}
