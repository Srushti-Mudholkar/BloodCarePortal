# main.tf — BloodCare infrastructure

provider "aws" {
  region = "us-east-1"
}

# Look up the latest Amazon Linux 2023 image (x86_64, matches t3.micro)
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }
}

# Upload my PUBLIC key so I can SSH in (the private key never leaves my Mac)
resource "aws_key_pair" "bloodcare_key" {
  key_name   = "bloodcare-terraform-key"      # was "bloodcare-key"
  public_key = file(pathexpand("~/.ssh/bloodcare-key.pub"))
}

resource "aws_security_group" "bloodcare_sg" {
  name        = "bloodcare-sg"
  description = "Allow SSH, HTTP, and backend traffic"

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_instance" "bloodcare_server" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = "t3.micro"
  key_name               = aws_key_pair.bloodcare_key.key_name
  vpc_security_group_ids = [aws_security_group.bloodcare_sg.id]

  tags = {
    Name = "BloodCare-Backend"
  }
}

# Print the server's public IP after apply
output "server_ip" {
  value = aws_instance.bloodcare_server.public_ip
}
