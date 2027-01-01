"""Turns a speed and a direction into the speed of each wheel."""


def wheels(speed, turn):
    left = speed + turn
    right = speed - turn
    # Neither wheel can go faster than 1.
    fastest = max(1, abs(left), abs(right))
    return left / fastest, right / fastest


if __name__ == "__main__":
    print(wheels(0.8, 0.4))
