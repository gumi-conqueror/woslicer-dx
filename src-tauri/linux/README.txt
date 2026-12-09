woslicer-dx for Linux
=====================

Requirements
------------

- Linux with glibc 2.39 or later, for example Ubuntu 24.04, Debian 13 or Linux Mint 22,
  or a newer release.
- WebKitGTK 4.1. For sound, also the GStreamer base and good plugins.

Install these packages one time:

  Debian, Ubuntu, Linux Mint:
    sudo apt install libwebkit2gtk-4.1-0

  Fedora:
    sudo dnf install webkit2gtk4.1 gstreamer1-plugins-good

  Arch Linux, Manjaro:
    sudo pacman -S --needed webkit2gtk-4.1 gst-plugins-base gst-plugins-good

  openSUSE:
    sudo zypper install libwebkit2gtk-4_1-0 gstreamer-plugins-base gstreamer-plugins-good

On Debian, Ubuntu and Linux Mint, the WebKitGTK package also installs the GStreamer plugins.

Run
---

  ./woslicer-dx

If WebKitGTK is not installed, the program stops with this error:
"error while loading shared libraries: libwebkit2gtk-4.1.so.0".
If the GStreamer plugins are not installed, the program plays no sound.

Update
------

Download the new archive and extract it over this folder. Your settings stay.

If you installed the .deb package of an earlier version, remove it first:

  sudo apt remove woslicer-dx
