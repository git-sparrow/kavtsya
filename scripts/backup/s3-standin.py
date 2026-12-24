"""Local TLS PUT/HEAD/GET/list byte store; deliberately does not implement R2 authorization."""

import hashlib
import http.server
import pathlib
import ssl
import urllib.parse
import xml.sax.saxutils

store = pathlib.Path("/tmp/objects")
store.mkdir()
paths = set()


def read_chunks(stream):
    chunks = []
    while True:
        size = int(stream.readline().split(b";", 1)[0], 16)
        if size == 0:
            while trailer := stream.readline():
                if trailer == b"\r\n":
                    return b"".join(chunks)
            raise ValueError("Missing chunk trailer terminator")
        chunks.append(stream.read(size))
        if stream.read(2) != b"\r\n":
            raise ValueError("Invalid chunk framing")


def has_request_checksum(headers):
    """R2 answers SignatureDoesNotMatch to request checksums the AWS CLI sends by default."""
    names = {name.lower() for name in headers.keys()}
    return (
        any(name.startswith("x-amz-checksum-") for name in names)
        or bool(names & {"x-amz-sdk-checksum-algorithm", "x-amz-trailer"})
        or "aws-chunked" in headers.get("Content-Encoding", "")
    )


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def object_file(self):
        return store / hashlib.sha256(self.path.encode()).hexdigest()

    def do_PUT(self):
        if self.headers.get("Transfer-Encoding") == "chunked":
            data = read_chunks(self.rfile)
        else:
            data = self.rfile.read(int(self.headers["Content-Length"]))
        if has_request_checksum(self.headers):
            body = b"<Error><Code>SignatureDoesNotMatch</Code></Error>"
            self.send_response(403)
            self.send_header("Content-Type", "application/xml")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.object_file().write_bytes(data)
        paths.add(urllib.parse.unquote(self.path))
        self.send_response(200)
        self.send_header("ETag", '"standin"')
        self.send_header("Content-Length", "0")
        self.end_headers()

    def list_objects(self, url):
        query = urllib.parse.parse_qs(url.query)
        prefix = f"{url.path}/{query.get('prefix', [''])[0]}"
        keys = sorted(path[len(url.path) + 1:] for path in paths if path.startswith(prefix))
        contents = "".join(
            f"<Contents><Key>{xml.sax.saxutils.escape(key)}</Key></Contents>" for key in keys
        )
        body = f"<ListBucketResult><IsTruncated>false</IsTruncated>{contents}</ListBucketResult>".encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/xml")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        if "list-type=2" in url.query:
            self.list_objects(url)
            return
        file = self.object_file()
        if not file.exists():
            self.send_error(404)
            return
        data = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("ETag", '\"standin\"')
        self.end_headers()
        self.wfile.write(data)

    def do_HEAD(self):
        file = self.object_file()
        if not file.exists():
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Length", str(file.stat().st_size))
        self.send_header("ETag", '"standin"')
        self.end_headers()


server = http.server.HTTPServer(("0.0.0.0", 443), Handler)
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain("/tmp/server.crt", "/tmp/server.key")
server.socket = context.wrap_socket(server.socket, server_side=True)
server.serve_forever()
