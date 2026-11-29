CREATE TABLE video_room_seats (
 room TEXT NOT NULL,
 seat TEXT NOT NULL,
 role TEXT NOT NULL CHECK (role IN ('host','guest')),
 expires INTEGER NOT NULL,
 PRIMARY KEY (room,seat)
);
CREATE INDEX video_room_seats_expiry ON video_room_seats(expires);
