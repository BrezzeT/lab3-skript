const express = require("express");
const MongoClient = require("mongodb").MongoClient;
const ObjectId = require("mongodb").ObjectId;

const app = express();
const jsonParser = express.json();

const mongoClient = new MongoClient("mongodb://localhost:27017/", {
    serverSelectionTimeoutMS: 3000, // Таймаут 3 секунды
    connectTimeoutMS: 3000,
});

let dbClient;

// CORS заголовки (на случай если нужны)
app.use(function(req, res, next) {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    next();
});

app.use(express.static(__dirname + "/public"));

// Тестовый endpoint для проверки работы сервера
app.get("/api/test", function(req, res){
    res.send({status: "ok", message: "Сервер працює"});
});

// Функция подключения с таймаутом
async function connectToMongoDB() {
    try {
        // Создаем Promise с таймаутом
        const connectPromise = mongoClient.connect();
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error("Таймаут підключення (3 секунди)")), 3000);
        });
        
        const client = await Promise.race([connectPromise, timeoutPromise]);
        
        console.log("✅ Підключено до MongoDB успішно!");
        dbClient = client;
        
        // Получаем базу данных и коллекцию
        const db = client.db("usersdb");
        app.locals.collection = db.collection("users");
        app.locals.db = db;
        
        app.listen(3000, function(){
            console.log("🚀 Сервер запущено на порту 3000");
            console.log("📱 Відкрийте в браузері: http://localhost:3000");
        });
        
    } catch (err) {
        console.error("❌ Помилка підключення до MongoDB!");
        console.error("Переконайтеся, що MongoDB запущений на localhost:27017");
        process.exit(1);
    }
}

// Запускаем подключение
connectToMongoDB();

app.get("/api/users", async function(req, res){
    // Проверяем подключение
    if(!dbClient || !app.locals.collection) {
        return res.status(500).send({error: "База даних не підключена"});
    }
    
    // Проверяем, что клиент еще подключен
    try {
        await dbClient.db("admin").command({ ping: 1 });
    } catch (pingErr) {
        return res.status(500).send({error: "MongoDB не відповідає"});
    }
    
    const collection = app.locals.collection;
    
    try {
        const findPromise = collection.find({}).toArray();
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error("Таймаут запиту до MongoDB (5 секунд)")), 5000);
        });
        
        const users = await Promise.race([findPromise, timeoutPromise]);
        
        // Преобразуем ObjectId в строку для каждого пользователя
        const usersWithStringId = users.map(user => ({
            _id: user._id.toString(),
            name: user.name,
            age: user.age
        }));
        
        res.send(usersWithStringId);
        
    } catch (error) {
        console.error("❌ Помилка при отриманні користувачів:", error.message);
        if (!res.headersSent) {
            res.status(500).send({error: error.message || "Помилка при отриманні даних"});
        }
    }
});

app.get("/api/users/:id", function(req, res){
    const collection = req.app.locals.collection;
    if(!collection) {
        return res.status(500).send({error: "База даних не підключена"});
    }
    try {
        const id = new ObjectId(req.params.id);
        collection.findOne({_id: id}, function(err, user){
            if(err) {
                console.error("Помилка при отриманні користувача:", err);
                return res.status(500).send({error: err.message});
            }
            if(!user) {
                return res.status(404).send({error: "Користувача не знайдено"});
            }
            // Преобразуем ObjectId в строку
            const userWithStringId = {
                _id: user._id.toString(),
                name: user.name,
                age: user.age
            };
            res.send(userWithStringId);
        });
    } catch (error) {
        return res.status(400).send({error: "Невірний формат ID"});
    }
});

app.post("/api/users", jsonParser, async function (req, res) {
    if(!req.body) {
        return res.status(400).send({error: "Тіло запиту порожнє"});
    }
    
    const collection = req.app.locals.collection;
    if(!collection) {
        return res.status(500).send({error: "База даних не підключена"});
    }
    
    const userName = req.body.name;
    const userAge = req.body.age;
    
    if(!userName || !userAge) {
        return res.status(400).send({error: "Не всі поля заповнені"});
    }
    
    const user = {name: userName, age: parseInt(userAge, 10)};
    
    try {
        const insertPromise = collection.insertOne(user);
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error("Таймаут додавання користувача (5 секунд)")), 5000);
        });
        
        const result = await Promise.race([insertPromise, timeoutPromise]);
        
        if(!result) {
            return res.status(500).send({error: "Результат операції порожній"});
        }
        
        const savedUser = {
            _id: result.insertedId.toString(), 
            name: userName, 
            age: parseInt(userAge, 10)
        };
        
        res.status(201).send(savedUser);
    } catch (insertError) {
        console.error("❌ Помилка при додаванні користувача:", insertError.message);
        return res.status(500).send({error: insertError.message});
    }
});

app.delete("/api/users/:id", async function(req, res){
    if(!dbClient || !app.locals.collection) {
        return res.status(500).send({error: "База даних не підключена"});
    }
    
    const collection = app.locals.collection;
    
    try {
        const id = new ObjectId(req.params.id);
        
        const deletePromise = collection.findOneAndDelete({_id: id});
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error("Таймаут видалення (5 секунд)")), 5000);
        });
        
        const result = await Promise.race([deletePromise, timeoutPromise]);
        
        if(!result || !result.value) {
            return res.status(404).send({error: "Користувача не знайдено"});
        }
        
        const user = result.value;
        const deletedUser = {
            _id: user._id.toString(),
            name: user.name,
            age: user.age
        };
        
        res.send(deletedUser);
        
    } catch (error) {
        console.error("❌ Помилка при видаленні користувача:", error.message);
        if (error.message.includes("Таймаут")) {
            return res.status(500).send({error: error.message});
        }
        if (error.message.includes("ObjectId")) {
            return res.status(400).send({error: "Невірний формат ID"});
        }
        return res.status(500).send({error: error.message || "Помилка при видаленні"});
    }
});

app.put("/api/users", jsonParser, function(req, res){
    if(!req.body) return res.sendStatus(400);
    
    const collection = req.app.locals.collection;
    if(!collection) {
        return res.status(500).send({error: "База даних не підключена"});
    }
    
    try {
        const id = new ObjectId(req.body.id);
        const userName = req.body.name;
        const userAge = req.body.age;
        
        collection.findOneAndUpdate({_id: id}, { $set: {age: userAge, name: userName}},
             {returnOriginal: false },function(err, result){
            if(err) {
                console.error("Помилка при оновленні користувача:", err);
                return res.status(500).send({error: err.message});
            }
            const user = result.value;
            res.send(user);
        });
    } catch (error) {
        return res.status(400).send({error: "Невірний формат ID"});
    }
});

// прослушиваем прерывание работы программы (ctrl-c)
process.on("SIGINT", () => {
    dbClient.close();
    process.exit();
});

