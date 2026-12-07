# 🍕 jwt-pizza-service

![Build Status](https://github.com/SmileJakoby/jwt-pizza-service/actions/workflows/ci.yml/badge.svg)
![Coverage badge](https://pizza-factory.cs329.click/api/badge/skardjac/jwtpizzaservicecoverage)

Backend service for making JWT pizzas. This service tracks users and franchises and orders pizzas. All order requests are passed to the JWT Pizza Factory where the pizzas are made.

JWTs are used for authentication objects.

## Deployment

In order for the server to work correctly it must be configured by providing a `config.js` file.

```js
module.exports =  {
    // Your JWT secret can be any random string you would like. It just needs to be secret.
   jwtSecret: 'yourjwtsecrethere',
   db: {
   connection: {
      host: '127.0.0.1',
      user: 'root',
      password: 'yourpasswordhere',
      database: 'pizza',
      connectTimeout: 60000,
   },
   listPerPage: 10,
   },
   factory: {
   url: 'https://pizza-factory.cs329.click',
   apiKey: 'yourapikeyhere',
   },
};
```

On startup, the service creates the database and tables if needed, ensures the default admin exists, and adds the five sample menu items if their titles are not already present. This does not run `generatePizzaData.sh`; that script separately adds sample users and franchise/store data.

`generatePizzaTrafficNew.sh <host>` generates an order each traffic cycle (30 seconds by default; set `TRAFFIC_INTERVAL` to change it). It reuses a single traffic user, registering it only if needed. Orders are stored and sent to the pizza factory, so they can incur real costs. The script uses the first listed franchise store, or franchise and store ID 1 if none is listed. Set `TRAFFIC_ONCE=1` to run only the initial checks, including at most one order if the traffic user has none.

Order item prices are taken from the menu on the server; any prices supplied in an order request are ignored.

The `pizza.creation.failures` metric counts failed `POST /api/order` requests, including failures before reaching the factory. `pizza.creation.duration` measures the full request, labeled by success or failure.

## Endpoints

You can get the documentation for all endpoints by making the following request.

```sh
curl localhost:3000/api/docs
```

## Development notes

Install the required packages.

```sh
npm install express jsonwebtoken mysql2 bcrypt
```

Nodemon is assumed to be installed globally so that you can have hot reloading when debugging.

```sh
npm -g install nodemon
```
