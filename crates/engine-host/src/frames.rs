//! The base protocol's frames: `Content-Length: N`, an empty line, then N bytes of UTF-8.

use std::io::{BufRead, Read, Write};

/// The largest message taken, in bytes. The capabilities document is about 330 kB and a report of
/// a long paper a few MB; a length past this is a broken header, not a message.
pub const MAX_FRAME: usize = 256 * 1024 * 1024;

/// The longest header line read, so that a stream with no line break in it is not kept whole.
const MAX_HEADER: u64 = 4096;

#[derive(Debug, thiserror::Error)]
pub enum FrameError {
    #[error("the engine's output could not be read or written: {0}")]
    Io(#[from] std::io::Error),
    #[error("the engine wrote a line that is no header: {0:?}")]
    NotAHeader(String),
    #[error("a message came with no Content-Length")]
    NoLength,
    #[error("a message of {0} bytes is over the limit")]
    TooLong(usize),
    #[error("the engine stopped in the middle of a message")]
    CutShort,
    #[error("a message is not text in UTF-8: {0}")]
    NotText(#[from] std::string::FromUtf8Error),
}

/// The next message, or `None` where the stream ends between two messages.
pub fn read_frame(from: &mut impl BufRead) -> Result<Option<String>, FrameError> {
    let mut length = None;
    let mut started = false;
    loop {
        let mut line = Vec::new();
        let read = from.by_ref().take(MAX_HEADER).read_until(b'\n', &mut line)?;
        if read == 0 {
            return if started { Err(FrameError::CutShort) } else { Ok(None) };
        }
        started = true;
        if !line.ends_with(b"\n") {
            return if (read as u64) < MAX_HEADER {
                Err(FrameError::CutShort)
            } else {
                Err(FrameError::NotAHeader(shown(&line)))
            };
        }
        let text = String::from_utf8_lossy(&line);
        let text = text.trim_end_matches(['\r', '\n']);
        if text.is_empty() {
            break;
        }
        let Some((name, value)) = text.split_once(':') else {
            return Err(FrameError::NotAHeader(shown(&line)));
        };
        if name.trim().eq_ignore_ascii_case("content-length") {
            let value = value.trim().parse::<usize>();
            length = Some(value.map_err(|_| FrameError::NotAHeader(shown(&line)))?);
        }
    }
    let length = length.ok_or(FrameError::NoLength)?;
    if length > MAX_FRAME {
        return Err(FrameError::TooLong(length));
    }
    let mut body = vec![0; length];
    from.read_exact(&mut body).map_err(|error| match error.kind() {
        std::io::ErrorKind::UnexpectedEof => FrameError::CutShort,
        _ => FrameError::Io(error),
    })?;
    Ok(Some(String::from_utf8(body)?))
}

/// Writes one message with its header, and flushes it.
pub fn write_frame(to: &mut impl Write, body: &str) -> Result<(), FrameError> {
    write!(to, "Content-Length: {}\r\n\r\n", body.len())?;
    to.write_all(body.as_bytes())?;
    to.flush()?;
    Ok(())
}

/// The start of a line, for an error a person may read.
fn shown(line: &[u8]) -> String {
    String::from_utf8_lossy(&line[..line.len().min(80)]).trim_end().to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn all(bytes: &[u8]) -> Vec<Result<Option<String>, FrameError>> {
        let mut from = Cursor::new(bytes.to_vec());
        let mut out = Vec::new();
        loop {
            let one = read_frame(&mut from);
            let last = !matches!(one, Ok(Some(_)));
            out.push(one);
            if last {
                return out;
            }
        }
    }

    #[test]
    fn what_is_written_is_what_is_read_whatever_the_language() {
        let mut stream = Vec::new();
        for text in ["{}", "\"été 論文 论文\"", ""] {
            write_frame(&mut stream, text).unwrap();
        }
        let read = all(&stream);
        assert_eq!(read[0].as_ref().unwrap().as_deref(), Some("{}"));
        assert_eq!(read[1].as_ref().unwrap().as_deref(), Some("\"été 論文 论文\""));
        assert_eq!(read[2].as_ref().unwrap().as_deref(), Some(""));
        assert!(matches!(read[3], Ok(None)));
    }

    #[test]
    fn the_length_is_of_bytes_and_not_of_letters() {
        let mut stream = Vec::new();
        write_frame(&mut stream, "é").unwrap();
        assert!(stream.starts_with(b"Content-Length: 2\r\n\r\n"));
    }

    #[test]
    fn another_header_and_another_case_are_read() {
        let read = all(b"Content-Type: x\r\ncontent-length: 2\r\n\r\nok");
        assert_eq!(read[0].as_ref().unwrap().as_deref(), Some("ok"));
    }

    #[test]
    fn a_line_that_is_no_header_is_said() {
        let read = all(b"Traceback (most recent call last)\r\n\r\n");
        assert!(matches!(&read[0], Err(FrameError::NotAHeader(line)) if line.starts_with("Trace")));
    }

    #[test]
    fn a_message_with_no_length_is_refused() {
        assert!(matches!(all(b"Content-Type: x\r\n\r\nok")[0], Err(FrameError::NoLength)));
    }

    #[test]
    fn a_length_past_the_limit_is_refused_before_it_is_kept() {
        let header = format!("Content-Length: {}\r\n\r\n", MAX_FRAME + 1);
        assert!(matches!(all(header.as_bytes())[0], Err(FrameError::TooLong(_))));
    }

    #[test]
    fn a_stream_that_stops_inside_a_message_is_not_a_quiet_end() {
        assert!(matches!(all(b"Content-Length: 5\r\n\r\nab")[0], Err(FrameError::CutShort)));
        assert!(matches!(all(b"Content-Length: 5\r\n")[0], Err(FrameError::CutShort)));
        assert!(matches!(all(b"Content-Le")[0], Err(FrameError::CutShort)));
    }

    #[test]
    fn a_message_that_is_not_text_is_refused_and_not_changed() {
        let read = all(b"Content-Length: 2\r\n\r\n\xff\xfe");
        assert!(matches!(&read[0], Err(FrameError::NotText(_))));
    }

    #[test]
    fn a_line_with_no_end_is_not_kept_whole() {
        let long = vec![b'a'; 10_000];
        assert!(matches!(all(&long)[0], Err(FrameError::NotAHeader(_))));
    }
}
