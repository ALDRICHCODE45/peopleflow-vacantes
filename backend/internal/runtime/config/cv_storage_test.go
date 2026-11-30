package config

import (
	"strings"
	"testing"
)

// cvS3 is a minimal valid CV_STORAGE=s3 environment (site media on S3 too, because disk site media lives in the CV root).
func cvS3(kv ...string) []string {
	return append([]string{"CV_STORAGE", "s3", "CV_S3_BUCKET", "cvs-bucket", "CV_S3_REGION", "us-east-1", "SITE_MEDIA_STORAGE", "s3", "SITE_MEDIA_S3_BUCKET", "media-bucket", "SITE_MEDIA_S3_REGION", "us-east-1"}, kv...)
}

func TestLoadCVStorageConfigValid(t *testing.T) {
	for _, tc := range []struct {
		name  string
		env   []string
		check func(CVStorageConfig) bool
	}{
		{"unset means disk without root: CV routes off", nil, func(c CVStorageConfig) bool { return c.Mode == "disk" && c.Root == "" && !c.Enabled() }},
		{"explicit disk without root: CV routes off", []string{"CV_STORAGE", "disk"}, func(c CVStorageConfig) bool { return c.Mode == "disk" && !c.Enabled() }},
		{"disk with root (today's behaviour)", []string{"CV_STORAGE_ROOT", "/var/lib/peopleflow/cvs/"}, func(c CVStorageConfig) bool {
			return c.Mode == "disk" && c.Root == "/var/lib/peopleflow/cvs" && c.Enabled() && c.Bucket == ""
		}},
		{"explicit disk with root", []string{"CV_STORAGE", "disk", "CV_STORAGE_ROOT", "/data/cvs"}, func(c CVStorageConfig) bool { return c.Root == "/data/cvs" && c.Enabled() }},
		{"disk ignores site media mode", []string{"CV_STORAGE_ROOT", "/data/cvs", "SITE_MEDIA_STORAGE", "s3"}, func(c CVStorageConfig) bool { return c.Enabled() }},
		{"s3 defaults", cvS3(), func(c CVStorageConfig) bool {
			return c.Mode == "s3" && c.Bucket == "cvs-bucket" && c.Region == "us-east-1" && c.Prefix == "cvs/v1" && c.Endpoint == "" && !c.ForcePathStyle && c.Root == "" && c.Enabled()
		}},
		{"s3 prefix trailing slash trimmed", cvS3("CV_S3_PREFIX", "cvs/"), func(c CVStorageConfig) bool { return c.Prefix == "cvs" }},
		{"s3 minio", cvS3("CV_S3_ENDPOINT", "http://127.0.0.1:9000", "CV_S3_FORCE_PATH_STYLE", "true"), func(c CVStorageConfig) bool {
			return c.Endpoint == "http://127.0.0.1:9000" && c.ForcePathStyle
		}},
		{"s3 path style false", cvS3("CV_S3_FORCE_PATH_STYLE", "false"), func(c CVStorageConfig) bool { return !c.ForcePathStyle }},
		{"s3 production without endpoint", cvS3("APP_ENV", "production"), func(c CVStorageConfig) bool { return c.Enabled() }},
		{"s3 shares the bucket with site media under another prefix", cvS3("SITE_MEDIA_S3_BUCKET", "cvs-bucket", "SITE_MEDIA_S3_PREFIX", "sites/v1"), func(c CVStorageConfig) bool { return c.Enabled() }},
		{"s3 shares the bucket with documents under another prefix", cvS3("DOCUMENT_STORAGE", "s3", "DOCUMENT_S3_BUCKET", "cvs-bucket"), func(c CVStorageConfig) bool { return c.Enabled() }},
		{"s3 same prefix as documents in another bucket", cvS3("CV_S3_PREFIX", "documents/v1", "DOCUMENT_STORAGE", "s3", "DOCUMENT_S3_BUCKET", "docs-bucket"), func(c CVStorageConfig) bool { return c.Enabled() }},
		{"s3 same prefix as site media in another bucket", cvS3("CV_S3_PREFIX", "shared", "SITE_MEDIA_S3_PREFIX", "shared"), func(c CVStorageConfig) bool { return c.Enabled() }},
		{"s3 ignores disk documents", cvS3("DOCUMENT_STORAGE_ROOT", "/data/documents"), func(c CVStorageConfig) bool { return c.Enabled() }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, err := LoadCVStorageConfig(docEnv(tc.env...))
			if err != nil {
				t.Fatal(err)
			}
			if !tc.check(c) {
				t.Fatalf("unexpected config %+v", c)
			}
		})
	}
}

func TestLoadCVStorageConfigInvalid(t *testing.T) {
	for _, tc := range []struct {
		name string
		env  []string
	}{
		{"mode is case sensitive", []string{"CV_STORAGE", "S3"}},
		{"unknown mode", []string{"CV_STORAGE", "gcs"}},
		{"relative root", []string{"CV_STORAGE_ROOT", "secret/cvs"}},
		{"filesystem root", []string{"CV_STORAGE_ROOT", "/"}},
		{"root with NUL", []string{"CV_STORAGE_ROOT", "/data/\x00secret"}},
		{"disk rejects bucket", []string{"CV_S3_BUCKET", "secret"}},
		{"disk rejects region", []string{"CV_S3_REGION", "secret"}},
		{"disk rejects prefix", []string{"CV_S3_PREFIX", "secret"}},
		{"disk rejects endpoint", []string{"CV_S3_ENDPOINT", "http://secret"}},
		{"disk rejects path style", []string{"CV_S3_FORCE_PATH_STYLE", "true"}},
		{"explicit disk rejects bucket", []string{"CV_STORAGE", "disk", "CV_STORAGE_ROOT", "/data/cvs", "CV_S3_BUCKET", "secret"}},
		{"s3 rejects root", cvS3("CV_STORAGE_ROOT", "/data/secret")},
		{"s3 requires site media on s3 (disk media lives in the CV root)", cvS3("SITE_MEDIA_STORAGE", "disk", "SITE_MEDIA_S3_BUCKET", "", "SITE_MEDIA_S3_REGION", "")},
		{"s3 requires site media on s3 when unset", []string{"CV_STORAGE", "s3", "CV_S3_BUCKET", "cvs-bucket", "CV_S3_REGION", "us-east-1"}},
		{"missing bucket", cvS3("CV_S3_BUCKET", "")},
		{"invalid bucket", cvS3("CV_S3_BUCKET", "SECRET/value")},
		{"double dot bucket", cvS3("CV_S3_BUCKET", "cvs..secret")},
		{"missing region", cvS3("CV_S3_REGION", "")},
		{"invalid region", cvS3("CV_S3_REGION", "secret/region")},
		{"absolute prefix", cvS3("CV_S3_PREFIX", "/secret")},
		{"traversal prefix", cvS3("CV_S3_PREFIX", "../secret")},
		{"double slash prefix", cvS3("CV_S3_PREFIX", "a//secret")},
		{"invalid prefix", cvS3("CV_S3_PREFIX", "secret?x")},
		{"bad bool", cvS3("CV_S3_FORCE_PATH_STYLE", "maybe")},
		{"endpoint scheme", cvS3("CV_S3_ENDPOINT", "file:///secret")},
		{"endpoint credentials", cvS3("CV_S3_ENDPOINT", "http://secret:secret@localhost")},
		{"endpoint query", cvS3("CV_S3_ENDPOINT", "http://localhost?secret")},
		{"endpoint fragment", cvS3("CV_S3_ENDPOINT", "http://localhost#secret")},
		{"endpoint path", cvS3("CV_S3_ENDPOINT", "http://localhost/secret")},
		{"endpoint malformed", cvS3("CV_S3_ENDPOINT", "://secret")},
		{"production endpoint", cvS3("CV_S3_ENDPOINT", "https://localhost", "APP_ENV", "production")},
		{"production endpoint any case", cvS3("CV_S3_ENDPOINT", "http://127.0.0.1:9000", "APP_ENV", "Production")},
		{"same bucket and prefix as site media", cvS3("SITE_MEDIA_S3_BUCKET", "cvs-bucket", "SITE_MEDIA_S3_PREFIX", "cvs/v1/")},
		{"same bucket and default prefix as site media", cvS3("CV_S3_PREFIX", "", "SITE_MEDIA_S3_BUCKET", "cvs-bucket", "SITE_MEDIA_S3_PREFIX", "cvs/v1")},
		{"same bucket and prefix as documents", cvS3("CV_S3_PREFIX", "files/", "DOCUMENT_STORAGE", "s3", "DOCUMENT_S3_BUCKET", "cvs-bucket", "DOCUMENT_S3_PREFIX", "files")},
		{"same bucket and default prefix as documents", cvS3("CV_S3_PREFIX", "documents/v1", "DOCUMENT_STORAGE", "s3", "DOCUMENT_S3_BUCKET", "cvs-bucket")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, err := LoadCVStorageConfig(docEnv(tc.env...))
			if err == nil {
				t.Fatalf("accepted %+v", c)
			}
			if strings.Contains(err.Error(), "secret") {
				t.Fatalf("environment value leaked: %v", err)
			}
		})
	}
}

func TestLoadCVStorageConfigNeedsLookup(t *testing.T) {
	if _, err := LoadCVStorageConfig(nil); err == nil {
		t.Fatal("nil lookup accepted")
	}
}
