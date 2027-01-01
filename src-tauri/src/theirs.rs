//! Somebody else's paper, which a journal sent. The engine keeps it in a folder of its own and marks
//! that. Here is whether a folder is one, so that the app opens it as one and writes nothing of it
//! elsewhere, and whether a place is one that OneDrive copies to the internet, which the person is
//! told before a paper is put there. Of other programs that do so, nothing here knows.

use std::fs;
use std::path::{Path, PathBuf};

use windows_registry::{CURRENT_USER, Key};

/// The engine's mark, by its name: that it is there is what counts, and not what it holds.
pub const MARK: &str = "confidential-paper.yaml";

/// The marked folder that `folder` is, or is in, by its own path or by where its links lead.
pub fn marked(folder: &Path) -> Option<PathBuf> {
    let real = dunce::canonicalize(folder).ok();
    [Some(folder), real.as_deref()]
        .into_iter()
        .flatten()
        .flat_map(Path::ancestors)
        .find(|one| one.is_absolute() && fs::symlink_metadata(one.join(MARK)).is_ok())
        .map(Path::to_path_buf)
}

#[tauri::command(async)]
pub fn theirs_marked(folder: PathBuf) -> Option<PathBuf> {
    marked(&folder)
}

#[tauri::command(async)]
pub fn theirs_copied(place: PathBuf) -> bool {
    is_within(&place, &one_drives(CURRENT_USER))
}

/// The variables in which OneDrive has its folder, or one of them.
const VARIABLES: &[&str] = &["OneDrive", "OneDriveConsumer", "OneDriveCommercial"];
/// Where it has that of each account, and of each library of a team, and under which name.
const KEPT: &[(&str, &str)] = &[
    (r"Software\Microsoft\OneDrive\Accounts", "UserFolder"),
    (r"Software\SyncEngines\Providers\OneDrive", "MountPoint"),
];

fn one_drives(registry: &Key) -> Vec<PathBuf> {
    let variables = VARIABLES.iter().filter_map(std::env::var_os).map(PathBuf::from);
    variables.chain(KEPT.iter().flat_map(|(at, name)| kept(registry, at, name))).collect()
}

fn kept(registry: &Key, at: &str, name: &str) -> Vec<PathBuf> {
    let Ok(all) = registry.open(at) else { return Vec::new() };
    let Ok(each) = all.keys() else { return Vec::new() };
    each.filter_map(|one| all.open(one).ok()?.get_string(name).ok()).map(PathBuf::from).collect()
}

/// Whether this place is in one of those folders. It may not be made yet.
fn is_within(place: &Path, folders: &[PathBuf]) -> bool {
    let Some(real) = place.ancestors().find_map(|one| dunce::canonicalize(one).ok()) else {
        return false;
    };
    let mut real_ones = folders.iter().filter_map(|one| dunce::canonicalize(one).ok());
    real_ones.any(|one| real.starts_with(one))
}

#[cfg(test)]
mod tests {
    // Clippy lets a test stop at once, but not the functions the tests share.
    #![allow(clippy::unwrap_used)]

    use std::process::Command;

    use tempfile::TempDir;

    use super::*;

    fn folder(within: &Path, name: &str) -> PathBuf {
        let folder = within.join(name);
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    /// Another name of a folder, which a person may have given.
    fn link(at: &Path, to: &Path) {
        let mut made = Command::new("cmd");
        made.args(["/c", "mklink", "/J"]).arg(at).arg(to);
        assert!(made.output().unwrap().status.success());
    }

    #[test]
    fn a_folder_is_marked_by_a_file_in_it_or_above_it_whatever_that_holds() {
        let own = TempDir::new().unwrap();
        let theirs = folder(own.path(), "論文 1");
        let version = folder(&theirs, "version-1");
        assert_eq!(marked(&version), None);
        fs::write(theirs.join(MARK), "").unwrap();
        assert_eq!(marked(&theirs), Some(theirs.clone()));
        assert_eq!(marked(&version), Some(theirs.clone()));
        assert_eq!(marked(&version.join("not-there")), Some(theirs));
        assert_eq!(marked(own.path()), None);
    }

    #[test]
    fn a_folder_that_leads_into_a_marked_one_is_in_it() {
        let own = TempDir::new().unwrap();
        let theirs = folder(own.path(), "theirs");
        fs::write(theirs.join(MARK), "").unwrap();
        let version = folder(&theirs, "version-1");
        let other = own.path().join("other");
        link(&other, &version);
        assert_eq!(marked(&other), Some(dunce::canonicalize(&theirs).unwrap()));
        fs::remove_dir(&other).unwrap();
    }

    /// Or a mark in the folder the app was started in would be found.
    #[test]
    fn a_path_that_does_not_say_where_it_is_is_in_no_marked_folder() {
        assert_eq!(marked(Path::new("")), None);
        assert_eq!(marked(Path::new("not-there")), None);
    }

    #[test]
    fn a_place_in_a_folder_that_is_copied_is_known_before_it_is_made() {
        let own = TempDir::new().unwrap();
        let cloud = folder(own.path(), "OneDrive - 大学");
        let beside = folder(own.path(), "OneDrive - 大学 2");
        let all = [own.path().join("not-there"), cloud.clone()];
        for place in [cloud.clone(), cloud.join("reviews"), cloud.join("reviews\\one")] {
            assert!(is_within(&place, &all), "{}", place.display());
        }
        for place in [beside, own.path().to_path_buf(), "reviews".into(), PathBuf::new()] {
            assert!(!is_within(&place, &all), "{}", place.display());
        }
        assert!(!is_within(&cloud, &[]));
        // By another name, and in other capitals.
        let other = own.path().join("papers");
        link(&other, &cloud);
        assert!(is_within(&other.join("one"), &all));
        assert!(is_within(&own.path().join("ONEDRIVE - 大学"), &all));
        fs::remove_dir(&other).unwrap();
    }

    /// A key of the test's own in the registry, removed with it.
    struct OwnKey(String);

    impl Drop for OwnKey {
        fn drop(&mut self) {
            let _ = CURRENT_USER.remove_tree(&self.0);
        }
    }

    #[test]
    fn the_folder_of_each_account_and_of_each_library_is_known() {
        let own = OwnKey(format!("Software\\manuscript-guard-test-{}", std::process::id()));
        let registry = CURRENT_USER.options().read().write().create().volatile().open(&own.0);
        let registry = registry.unwrap();
        let add = |at: &str, name: &str, says: &str| {
            let mut options = registry.options();
            let key = options.read().write().create().volatile().open(at).unwrap();
            key.set_string(name, says).unwrap();
        };
        let [(accounts, folder), (libraries, mount)] = KEPT else { panic!("there are two") };
        add(&format!("{accounts}\\Personal"), folder, "C:\\one");
        add(&format!("{accounts}\\Business1"), folder, "C:\\two");
        // One that is not signed in to has none.
        add(&format!("{accounts}\\Business2"), "UserEmail", "");
        add(&format!("{libraries}\\0"), mount, "C:\\three");
        let all = one_drives(&registry);
        for one in ["C:\\one", "C:\\two", "C:\\three"] {
            assert!(all.contains(&one.into()), "{one}");
        }
        let variables = VARIABLES.iter().filter_map(std::env::var_os).count();
        assert_eq!(all.len(), variables + 3);
    }
}
