package com.serviceforge.service;

public class InvalidBookingException extends IllegalArgumentException {

    public InvalidBookingException(String message) {
        super(message);
    }
}
