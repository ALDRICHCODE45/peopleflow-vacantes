package config

import (
	"errors"
	"net/url"
	"strconv"
	"strings"
)

// DefaultCVS3Prefix is the key prefix of candidate CVs when CV_S3_PREFIX is unset. It differs from the documents default
// (DefaultDocumentS3Prefix) by construction.
const DefaultCVS3Prefix = "cvs/v1"

// CVStorageConfig selects the candidate CV storage. It deliberately contains no credentials: the AWS SDK owns their
// lifecycle.
type CVStorageConfig struct {
	// Mode is "disk" or "s3".
	Mode string
	// Root is the absolute private directory (disk only). Empty with Mode "disk" means CV routes are disabled.
	Root string
	// Bucket, Region, Prefix, Endpoint and ForcePathStyle configure S3 (s3 only). Prefix has no trailing slash.
	Bucket, Region, Prefix, Endpoint string
	ForcePathStyle                   bool
}

// Enabled reports whether a CV storage can be built. With it false every CV library route answers 503
// cv_storage_unavailable and the rest of the API is unaffected.
func (c CVStorageConfig) Enabled() bool {
	return c.Mode == "s3" || (c.Mode == "disk" && c.Root != "")
}

// LoadCVStorageConfig validates CV_STORAGE and the CV_* variables. Errors are static messages that never echo
// environment values. Disk mode keeps the CV_STORAGE_ROOT rules of LoadCVConfig unchanged. It also reads SITE_MEDIA_*,
// DOCUMENT_* and APP_ENV to refuse namespaces shared with site media or documents and an S3 endpoint override in
// production. S3 mode requires SITE_MEDIA_STORAGE=s3 because disk site media lives in CV_STORAGE_ROOT.
func LoadCVStorageConfig(getenv func(string) string) (CVStorageConfig, error) {
	if getenv == nil {
		return CVStorageConfig{}, errors.New("CV storage configuration lookup required")
	}
	c := CVStorageConfig{Mode: getenv("CV_STORAGE")}
	if c.Mode == "" {
		c.Mode = "disk"
	}
	if c.Mode != "disk" && c.Mode != "s3" {
		return CVStorageConfig{}, errors.New("CV_STORAGE must be disk or s3")
	}
	bucket, region, prefix, endpoint := getenv("CV_S3_BUCKET"), getenv("CV_S3_REGION"), getenv("CV_S3_PREFIX"), getenv("CV_S3_ENDPOINT")
	force := getenv("CV_S3_FORCE_PATH_STYLE")

	if c.Mode == "disk" {
		if bucket != "" || region != "" || prefix != "" || endpoint != "" || force != "" {
			return CVStorageConfig{}, errors.New("CV_S3_* requires CV_STORAGE=s3")
		}
		disk, err := LoadCVConfig(getenv)
		if err != nil {
			return CVStorageConfig{}, err
		}
		c.Root = disk.Root
		return c, nil
	}

	if strings.TrimSpace(getenv(EnvCVStorageRoot)) != "" {
		return CVStorageConfig{}, errors.New("CV_STORAGE_ROOT requires CV_STORAGE=disk")
	}
	if getenv("SITE_MEDIA_STORAGE") != "s3" {
		return CVStorageConfig{}, errors.New("CV_STORAGE=s3 requires SITE_MEDIA_STORAGE=s3 (disk site media lives in CV_STORAGE_ROOT)")
	}
	if !siteBucketPattern.MatchString(bucket) || strings.Contains(bucket, "..") {
		return CVStorageConfig{}, errors.New("CV_S3_BUCKET must be a valid bucket name")
	}
	if !siteRegionPattern.MatchString(region) {
		return CVStorageConfig{}, errors.New("CV_S3_REGION is required and must be a region identifier")
	}
	if prefix == "" {
		prefix = DefaultCVS3Prefix
	}
	if !sitePrefixPattern.MatchString(prefix) || strings.HasPrefix(prefix, "/") || strings.Contains(prefix, "//") {
		return CVStorageConfig{}, errors.New("CV_S3_PREFIX must be a relative key prefix (letters, digits, slash, underscore, hyphen)")
	}
	prefix = strings.TrimSuffix(prefix, "/")
	if force != "" {
		var err error
		if c.ForcePathStyle, err = strconv.ParseBool(force); err != nil {
			return CVStorageConfig{}, errors.New("CV_S3_FORCE_PATH_STYLE must be a boolean")
		}
	}
	if endpoint != "" {
		if strings.EqualFold(getenv("APP_ENV"), "production") {
			return CVStorageConfig{}, errors.New("CV_S3_ENDPOINT is forbidden in production")
		}
		u, err := url.Parse(endpoint)
		if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || u.Opaque != "" {
			return CVStorageConfig{}, errors.New("CV_S3_ENDPOINT must be an http(s) origin without credentials, path, query or fragment")
		}
	}
	// CVs never share a namespace with site media or documents: CV reconciliation deletes unreferenced keys.
	if getenv("SITE_MEDIA_S3_BUCKET") == bucket && strings.TrimSuffix(getenv("SITE_MEDIA_S3_PREFIX"), "/") == prefix {
		return CVStorageConfig{}, errors.New("CV_S3_PREFIX must differ from SITE_MEDIA_S3_PREFIX in a shared bucket")
	}
	if getenv("DOCUMENT_STORAGE") == "s3" && getenv("DOCUMENT_S3_BUCKET") == bucket {
		documentPrefix := getenv("DOCUMENT_S3_PREFIX")
		if documentPrefix == "" {
			documentPrefix = DefaultDocumentS3Prefix
		}
		if strings.TrimSuffix(documentPrefix, "/") == prefix {
			return CVStorageConfig{}, errors.New("CV_S3_PREFIX must differ from DOCUMENT_S3_PREFIX in a shared bucket")
		}
	}
	c.Bucket, c.Region, c.Prefix, c.Endpoint = bucket, region, prefix, endpoint
	return c, nil
}
