jest.mock('mysql2/promise', () => ({
  createConnection: jest.fn().mockResolvedValue({
    execute: jest.fn(async (sql) => [sql.startsWith('SELECT') ? [] : { insertId: 1 }]),
    query: jest.fn().mockResolvedValue([[]]),
    end: jest.fn(),
  }),
}));
jest.mock('../logger.js', () => ({
  httpLogger: (req, res, next) => next(),
  logDatabase: jest.fn(),
  logException: jest.fn(),
  logFactory: jest.fn(),
}));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const config = require('../config.js');
const { DB } = require('./database.js');
const app = require('../service.js');

beforeAll(async () => {
  await DB.initialized;
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('stores and returns menu prices instead of supplied item prices', async () => {
  const connection = { end: jest.fn() };
  jest.spyOn(DB, 'getConnection').mockResolvedValue(connection);
  const query = jest.spyOn(DB, 'query')
    .mockResolvedValueOnce([{ id: 1, price: 0.0042 }])
    .mockResolvedValueOnce([{ id: 2, price: 0.0038 }])
    .mockResolvedValueOnce({ insertId: 7 })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({});

  const order = await DB.addDinerOrder({ id: 3 }, {
    franchiseId: 1,
    storeId: 1,
    items: [
      { menuId: 1, description: 'First', price: 0.0001 },
      { menuId: '2', description: 'Second' },
    ],
  });

  expect(order.items).toEqual([
    { menuId: 1, description: 'First', price: 0.0042 },
    { menuId: 2, description: 'Second', price: 0.0038 },
  ]);
  expect(query.mock.calls[3][2]).toEqual([7, 1, 'First', 0.0042]);
  expect(query.mock.calls[4][2]).toEqual([7, 2, 'Second', 0.0038]);
  expect(connection.end).toHaveBeenCalled();
});

test('rejects unknown menu items before creating an order', async () => {
  const connection = { end: jest.fn() };
  jest.spyOn(DB, 'getConnection').mockResolvedValue(connection);
  const query = jest.spyOn(DB, 'query').mockResolvedValueOnce([]);

  await expect(DB.addDinerOrder({ id: 3 }, {
    franchiseId: 1,
    storeId: 1,
    items: [{ menuId: 999, description: 'Unknown', price: 0.0001 }],
  })).rejects.toMatchObject({ statusCode: 400, message: 'unknown menu item' });

  expect(query).toHaveBeenCalledTimes(1);
  expect(connection.end).toHaveBeenCalled();
});

test('forwards the menu price to the factory and returns it to the diner', async () => {
  const connection = { end: jest.fn() };
  jest.spyOn(DB, 'getConnection').mockResolvedValue(connection);
  jest.spyOn(DB, 'isLoggedIn').mockResolvedValue(true);
  jest.spyOn(DB, 'query')
    .mockResolvedValueOnce([{ id: 1, price: 0.0042 }])
    .mockResolvedValueOnce({ insertId: 7 })
    .mockResolvedValueOnce({});
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true, status: 200, text: async () => '{}',
  });
  const token = jwt.sign({ id: 3, name: 'Test', email: 'test@example.test', roles: [] }, config.jwtSecret);

  const response = await request(app)
    .post('/api/order')
    .set('Authorization', `Bearer ${token}`)
    .send({
      franchiseId: 1,
      storeId: 1,
      items: [{ menuId: 1, description: 'First', price: 0.0001 }],
    });

  expect(response.status).toBe(200);
  expect(response.body.order.items[0].price).toBe(0.0042);
  expect(JSON.parse(fetch.mock.calls[0][1].body).order.items[0].price).toBe(0.0042);
});
