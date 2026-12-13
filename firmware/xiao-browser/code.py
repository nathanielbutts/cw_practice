"""Seeed XIAO RP2040 USB keyboard adapter for the CW Trainer web console."""

import time

import board
import digitalio
import microcontroller
import usb_hid
from adafruit_hid.keyboard import Keyboard
from adafruit_hid.keycode import Keycode


class Contact:
    def __init__(self, pin, debounce_ns):
        self.pin = digitalio.DigitalInOut(pin)
        self.pin.switch_to_input(pull=digitalio.Pull.UP)
        self.debounce_ns = debounce_ns
        self.reset(time.monotonic_ns())

    def reset(self, now):
        self.raw = not self.pin.value
        self.pressed = self.raw
        self.changed_at = now

    def update(self, now):
        pressed = not self.pin.value
        if pressed != self.raw:
            self.raw = pressed
            self.changed_at = now
        if pressed == self.pressed or now - self.changed_at < self.debounce_ns:
            return False
        self.pressed = pressed
        return True


def led(pin):
    channel = digitalio.DigitalInOut(pin)
    channel.switch_to_output(value=True)  # Active low.
    return channel


keyboard = Keyboard(usb_hid.devices)
contacts = (Contact(board.D6, 5_000_000), Contact(board.D7, 5_000_000))
mode_button = Contact(board.D8, 40_000_000)
red = led(microcontroller.pin.GPIO17)
green = led(microcontroller.pin.GPIO16)
blue = led(microcontroller.pin.GPIO25)

paddle_mode = False
wait_for_release = [contact.pressed for contact in contacts]


def show_mode():
    red.value = paddle_mode
    green.value = not paddle_mode
    print("CW Trainer web keyer:", "PADDLE (Z/X)" if paddle_mode else "STRAIGHT (Space)")


show_mode()

while True:
    now = time.monotonic_ns()

    if mode_button.update(now) and mode_button.pressed:
        keyboard.release_all()
        paddle_mode = not paddle_mode
        for index, contact in enumerate(contacts):
            contact.reset(now)
            wait_for_release[index] = contact.pressed
        show_mode()

    keycodes = (Keycode.Z, Keycode.X) if paddle_mode else (Keycode.SPACE, None)
    for index, contact in enumerate(contacts):
        if not contact.update(now):
            continue
        if wait_for_release[index]:
            if not contact.pressed:
                wait_for_release[index] = False
            continue
        keycode = keycodes[index]
        if keycode is None:
            continue
        if contact.pressed:
            keyboard.press(keycode)
        else:
            keyboard.release(keycode)

    time.sleep(0.001)
