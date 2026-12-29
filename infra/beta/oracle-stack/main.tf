# One free Oracle Cloud server for MILA, with only the ports it needs.
# Launched from the "Deploy to Oracle Cloud" button in docs/guides/go-online.md.
terraform {
  required_version = ">= 1.2"
  required_providers {
    oci = { source = "oracle/oci" }
  }
}

provider "oci" {
  region = var.region
}

variable "tenancy_ocid" { type = string }
variable "compartment_ocid" { type = string }
variable "region" { type = string }
variable "test_code" {
  type      = string
  sensitive = true
  validation {
    condition     = can(regex("^[0-9]{6}$", var.test_code))
    error_message = "The test sign-in code must be exactly 6 digits."
  }
}
variable "admin_password" {
  type      = string
  default   = ""
  sensitive = true
  validation {
    condition     = can(regex("^([A-Za-z0-9_-]{12,64})?$", var.admin_password))
    error_message = "Use 12 to 64 letters, digits, - or _, or leave it empty."
  }
}
variable "availability_domain_number" {
  type    = number
  default = 1
}
variable "ssh_public_key" {
  type    = string
  default = ""
}
variable "domain" {
  type    = string
  default = ""
  validation {
    condition     = can(regex("^([a-z0-9-]+(\\.[a-z0-9-]+)+)?$", var.domain))
    error_message = "Enter a domain such as mila.app, or leave it empty."
  }
}
variable "git_ref" {
  type    = string
  default = "main"
  validation {
    condition     = can(regex("^[A-Za-z0-9._/-]+$", var.git_ref))
    error_message = "Not a branch or tag name."
  }
}
variable "github_token" {
  type      = string
  default   = ""
  sensitive = true
  validation {
    condition     = can(regex("^[A-Za-z0-9_]*$", var.github_token))
    error_message = "Not a GitHub token."
  }
}

locals {
  tcp_ports = var.ssh_public_key == "" ? [80, 443, 7881] : [22, 80, 443, 7881]
  udp_ports = [{ min = 3478, max = 3478 }, { min = 50000, max = 50200 }]
}

data "oci_identity_availability_domain" "ad" {
  compartment_id = var.tenancy_ocid
  ad_number      = var.availability_domain_number
}

data "oci_core_images" "ubuntu" {
  compartment_id           = var.compartment_ocid
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = "VM.Standard.A1.Flex"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_vcn" "mila" {
  compartment_id = var.compartment_ocid
  display_name   = "mila"
  cidr_blocks    = ["10.20.0.0/16"]
}

resource "oci_core_internet_gateway" "mila" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.mila.id
}

resource "oci_core_route_table" "mila" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.mila.id
  route_rules {
    destination       = "0.0.0.0/0"
    network_entity_id = oci_core_internet_gateway.mila.id
  }
}

resource "oci_core_security_list" "mila" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.mila.id
  egress_security_rules {
    destination = "0.0.0.0/0"
    protocol    = "all"
  }
  dynamic "ingress_security_rules" {
    for_each = local.tcp_ports
    content {
      source   = "0.0.0.0/0"
      protocol = "6"
      tcp_options {
        min = ingress_security_rules.value
        max = ingress_security_rules.value
      }
    }
  }
  dynamic "ingress_security_rules" {
    for_each = local.udp_ports
    content {
      source   = "0.0.0.0/0"
      protocol = "17"
      udp_options {
        min = ingress_security_rules.value.min
        max = ingress_security_rules.value.max
      }
    }
  }
}

resource "oci_core_subnet" "mila" {
  compartment_id    = var.compartment_ocid
  vcn_id            = oci_core_vcn.mila.id
  cidr_block        = "10.20.1.0/24"
  route_table_id    = oci_core_route_table.mila.id
  security_list_ids = [oci_core_security_list.mila.id]
}

resource "oci_core_instance" "mila" {
  compartment_id      = var.compartment_ocid
  availability_domain = data.oci_identity_availability_domain.ad.name
  display_name        = "mila"
  shape               = "VM.Standard.A1.Flex"
  # The whole Always Free allowance (2 OCPU, 12 GB since 2026).
  shape_config {
    ocpus         = 2
    memory_in_gbs = 12
  }
  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu.images[0].id
    boot_volume_size_in_gbs = 100
  }
  create_vnic_details {
    subnet_id        = oci_core_subnet.mila.id
    assign_public_ip = true
  }
  metadata = merge(
    {
      user_data = base64encode(join("\n", [
        "#!/bin/bash",
        "export HOME=/root MILA_TEST_CODE='${var.test_code}' MILA_REF='${var.git_ref}' MILA_DOMAIN='${var.domain}' MILA_GITHUB_TOKEN='${var.github_token}' MILA_ADMIN_PASSWORD='${var.admin_password}'",
        "base64 -d > /root/bootstrap.sh <<'MILA_EOF'",
        filebase64("${path.module}/bootstrap.sh"),
        "MILA_EOF",
        "bash /root/bootstrap.sh",
        "",
      ]))
    },
    var.ssh_public_key == "" ? {} : { ssh_authorized_keys = var.ssh_public_key },
  )
  lifecycle {
    # A newer Ubuntu image or an edited script must never replace a running server.
    ignore_changes = [source_details, metadata]
  }
}

locals {
  base = var.domain != "" ? var.domain : "${replace(oci_core_instance.mila.public_ip, ".", "-")}.sslip.io"
}

output "server_address" {
  description = "Paste this into the app build."
  value       = "https://api.${local.base}"
}
output "admin_website" {
  description = "For moderators. User name admin, with the first password you chose."
  value       = "https://api.${local.base}/admin/"
}
output "health_check" {
  description = "Shows ok when the server is ready, about 20 minutes after this finishes."
  value       = "https://api.${local.base}/v1/health"
}
output "public_ip" { value = oci_core_instance.mila.public_ip }
